"""Kaggle-only int4 simulation with LoRA pilot, assembled with synthetic samples by submit_qwen.py."""
import json
import os
from pathlib import Path
import subprocess
import sys
import time

os.environ.update(USE_TF="0", USE_FLAX="0", HF_HUB_DISABLE_XET="1", TOKENIZERS_PARALLELISM="false")
subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "transformers==4.53.3",
                       "peft==0.16.0", "huggingface-hub>=0.30,<1",
                       "tokenizers>=0.21,<0.22"])
import torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from transformers import get_cosine_schedule_with_warmup, set_seed
from peft import get_peft_model, LoraConfig

# PILOT_CONFIG
assert torch.cuda.is_available()
set_seed(8521)
print(torch.cuda.get_device_name(), BASE, {k:len(v) for k,v in data.items()}, flush=True)
out = Path("sandbox-qwen")
out.mkdir(exist_ok=True)
tok = AutoTokenizer.from_pretrained(BASE, revision=REVISION, padding_side="left")
base = AutoModelForCausalLM.from_pretrained(BASE, revision=REVISION, device_map={"": 0},
    use_safetensors=True, torch_dtype=torch.float16)
# Simulate exactly the frozen symmetric int4 browser weights during training.
# Keep them expanded in FP16 on the GPU. Tied parameters are visited once.
with torch.no_grad():
    for weight in base.parameters():
        if weight.ndim == 2:
            for tile in weight.split(2048):
                blocks = tile.float().reshape(-1,64)
                scale = (blocks.abs().amax(1,keepdim=True)/7).clamp_min(1e-10)
                tile.copy_(((blocks/scale).round()*scale).reshape_as(tile))
cfg = LoraConfig(task_type="CAUSAL_LM", r=16, lora_alpha=32, lora_dropout=.05,
                 target_modules=["q_proj", "k_proj", "v_proj", "o_proj"])
model = get_peft_model(base, cfg)
model.print_trainable_parameters()


def prompt(text):
    return tok.apply_chat_template([dict(role="system",content=SYSTEM), dict(role="user",content=text)],
                                   tokenize=False, add_generation_prompt=True)


def encode(row):
    text, label, rows = row
    source = tok.encode(prompt(text), add_special_tokens=False)
    target = tok.encode("\n".join([label]+rows), add_special_tokens=False) + [tok.eos_token_id]
    assert len(source)+len(target) <= 256 and len(target) <= 80
    return source + target, [-100]*len(source) + target


@torch.inference_mode()
def generate(cases):
    model.eval()
    output = []
    for i in range(0,len(cases),16):
        chunk = cases[i:i+16]
        batch = tok([prompt(text) for text, _, _ in chunk], padding=True, add_special_tokens=False,
                    return_tensors="pt").to("cuda")
        tokens = model.generate(**batch, max_new_tokens=80, do_sample=False, use_cache=True,
                                pad_token_id=tok.pad_token_id)
        output.extend(tok.batch_decode(tokens[:,batch.input_ids.shape[1]:], skip_special_tokens=True))
    return output


# Keep all answers out of the inputs and mask instruction and padding tokens in the loss.
examples = [encode(x) for x in data["train"]]
params = [p for p in model.parameters() if p.requires_grad]
opt = torch.optim.AdamW(params, lr=2.5e-4)
scaler = torch.amp.GradScaler("cuda")
batch = 16
epochs = 2
steps = epochs * ((len(examples)+batch-1)//batch)
schedule = get_cosine_schedule_with_warmup(opt, 10, steps)
start = time.monotonic()
model.train()
for epoch in range(epochs):
    for i, indices in enumerate(torch.randperm(len(examples)).split(batch)):
        records = [examples[j] for j in indices.tolist()]
        length = max(len(x) for x, _ in records)
        ids = torch.tensor([x+[tok.pad_token_id]*(length-len(x)) for x,_ in records], device="cuda")
        targets = torch.tensor([y+[-100]*(length-len(y)) for _,y in records], device="cuda")
        opt.zero_grad(set_to_none=True)
        with torch.autocast(device_type="cuda", dtype=torch.float16):
            loss = model(input_ids=ids, attention_mask=ids.ne(tok.pad_token_id),
                         labels=targets, use_cache=False).loss
        assert torch.isfinite(loss)
        scaler.scale(loss).backward()
        scaler.unscale_(opt)
        torch.nn.utils.clip_grad_norm_(params, 1.0)
        scale = scaler.get_scale()
        scaler.step(opt)
        scaler.update()
        if scaler.get_scale() >= scale:
            schedule.step()
        if i % 20 == 0:
            print("epoch", epoch+1, "step", i, "loss", loss.item(), "elapsed", time.monotonic()-start, flush=True)
    model.save_pretrained(out, safe_serialization=True, save_embedding_layers=False)

report = dict(base=BASE, revision=REVISION, system=SYSTEM, train=len(examples), epochs=epochs, block=64,
              train_seconds=round(time.monotonic()-start,2), gpu=torch.cuda.get_device_name(),
              peak_bytes=torch.cuda.max_memory_allocated(), trainable=sum(p.numel() for p in params))
(out / "training.json").write_text(json.dumps(report, indent=2))
print(report,flush=True)
for name in ["manual","synthetic","independent"]:
    answers = generate(data[name])
    (out / (name+".json")).write_text(json.dumps(list(zip(data[name], answers)), indent=2))
    correct = sum(a.strip()=="\n".join([label]+rows) for (_,label,rows),a in zip(data[name],answers))
    print(name, correct, "/",len(answers),flush=True)
