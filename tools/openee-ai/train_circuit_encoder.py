"""Private Kaggle GPU entry point, assembled by submit_circuit.py."""
import os
import subprocess
import sys

os.environ.update(USE_TF="0", USE_FLAX="0", TOKENIZERS_PARALLELISM="false", HF_HUB_DISABLE_XET="1")
subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "transformers==4.53.3",
                       "huggingface-hub>=0.30,<1", "tokenizers>=0.21,<0.22"])
# DATA
# MODEL
from safetensors.torch import save_file
from transformers import BertTokenizerFast, get_cosine_schedule_with_warmup

assert torch.cuda.is_available(), "Kaggle GPU required"
torch.manual_seed(7539)
print("Training", BASE, "on", torch.cuda.get_device_name(), flush=True)
tok = BertTokenizerFast.from_pretrained(BASE, revision=REVISION)
encoder = BertModel.from_pretrained(BASE, revision=REVISION, use_safetensors=True,
                                   attn_implementation="eager", add_pooling_layer=False)
k = len(LABELS)
model = CircuitEncoder(encoder, k, len(ROWS)).cuda()
out = Path("circuit-encoder")
out.mkdir(exist_ok=True)
tok.save_pretrained(out)
encoder.config.save_pretrained(out)
(out / "schema.json").write_text(json.dumps({"labels": LABELS, "rows": ROWS}))


def encode(data):
    x = tok([p for p, _, _ in data], padding="max_length", max_length=48,
            truncation=True, return_tensors="pt")
    y = torch.tensor([LABELS.index(label) for _, label, _ in data], device="cuda")
    nets = torch.tensor([[row in rows for row in ROWS] for _, _, rows in data],
                        dtype=torch.float32, device="cuda")
    return x.input_ids.cuda(), x.attention_mask.cuda(), y, nets


train, valid, test = map(encode, generate_circuits())
batch, epochs = 128, 5
steps = (len(train[2])+batch-1)//batch
opt = torch.optim.AdamW([dict(params=encoder.parameters(), lr=1.5e-4),
                         dict(params=model.head.parameters(), lr=.002)])
schedule = get_cosine_schedule_with_warmup(opt, steps//3, epochs*steps)


@torch.no_grad()
def evaluate(data):
    model.eval()
    ids, mask, labels, nets = data
    pred = torch.cat([model(x, m) for x, m in zip(ids.split(batch), mask.split(batch))])
    correct = pred[:, :k].argmax(1) == labels
    rows = ((pred[:, k:] > 0) == nets.bool()).all(1)
    reject = labels == LABELS.index("reject")
    graph = nets.sum(1) > 0
    return dict(intent=correct.float().mean().item(), graph=rows[graph].float().mean().item(),
                reject=correct[reject].float().mean().item(), exact=(correct & rows).float().mean().item())


best = -1
for epoch in range(epochs):
    model.train()
    for i, idx in enumerate(torch.randperm(len(train[2]), device="cuda").split(batch)):
        opt.zero_grad(set_to_none=True)
        logits = model(train[0][idx], train[1][idx])
        loss = nn.functional.cross_entropy(logits[:, :k], train[2][idx])
        loss += 3 * nn.functional.binary_cross_entropy_with_logits(logits[:, k:], train[3][idx])
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.)
        opt.step()
        schedule.step()
        if i % 150 == 0:
            print(epoch + 1, i, loss.item(), flush=True)
    perf = evaluate(valid)
    print("Validation", epoch+1, perf, flush=True)
    if perf["exact"] > best:
        best = perf["exact"]
        selected = epoch+1
        save_file(model.state_dict(), out / "model.safetensors")

from safetensors.torch import load_file
model.load_state_dict(load_file(out / "model.safetensors"))
metrics = dict(base=BASE, revision=REVISION, gpu=torch.cuda.get_device_name(), epochs=epochs,
               selected=selected, validation=best, test=evaluate(test), train_count=len(train[2]),
               test_count=len(test[2]))
print(metrics, flush=True)
(out / "training.json").write_text(json.dumps(metrics, indent=2))
