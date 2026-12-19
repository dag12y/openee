"""Run via submit.py. Kaggle provides CUDA PyTorch."""
import os
import subprocess
import sys

os.environ.update(USE_TF="0", USE_FLAX="0", TOKENIZERS_PARALLELISM="false")
print("Installing training dependencies", flush=True)
subprocess.check_call([sys.executable, "-m", "pip", "install", "-q", "transformers==4.53.3",
                       "sentencepiece", "huggingface-hub>=0.30,<1", "tokenizers>=0.21,<0.22"])
# MODEL
from transformers import AutoTokenizer, get_cosine_schedule_with_warmup

base = "google/flan-t5-small"
revision = "0fc9ddf78a1e988dac52e2dac162b0ede4fd74ab"
assert torch.cuda.is_available(), "Kaggle GPU required"
torch.manual_seed(4836)
print("Loading", base, "on", torch.cuda.get_device_name(), flush=True)
tokenizer = AutoTokenizer.from_pretrained(base, revision=revision)
model = Controller(T5EncoderModel.from_pretrained(base, revision=revision), len(LABELS)).cuda()
out = Path("controller")
out.mkdir(exist_ok=True)
tokenizer.save_pretrained(out)
model.encoder.config.save_pretrained(out)
(out / "labels.json").write_text(json.dumps(LABELS))


def encode(rows):
    texts = [normalize(c) for r in rows for c in r["clauses"]]
    y = [LABELS.index(label) for r in rows for label in r["labels"]]
    x = tokenizer(texts, padding="max_length", max_length=40, truncation=True, return_tensors="pt")
    return x.input_ids.cuda(), x.attention_mask.cuda(), torch.tensor(y, device="cuda")


print("Preparing train, validation and test clauses", flush=True)
train, validation, test = map(encode, generate())
batch, epochs = 80, 4
size = len(train[2])
steps = (size + batch - 1) // batch
optimizer = torch.optim.AdamW([dict(params=model.encoder.parameters(), lr=1e-4),
                               dict(params=model.head.parameters(), lr=.002)])
scheduler = get_cosine_schedule_with_warmup(optimizer, steps // 3, epochs * steps)
start, best = 0, -1
checkpoint = next(Path("/kaggle/input").rglob("openee-checkpoint.pt"), None)
if checkpoint:
    state = torch.load(checkpoint, map_location="cpu", weights_only=True)
    assert state["labels"] == LABELS
    start, best = state["epoch"], state["best"]
    model.load_state_dict(state["model"])
    optimizer.load_state_dict(state["optimizer"])
    scheduler.load_state_dict(state["scheduler"])
    torch.save(state["best_model"], out / "model.pt")
    del state


@torch.no_grad()
def accuracy(data):
    model.eval()
    ids, mask, y = data
    pred = torch.cat([model(i, m).argmax(-1) for i, m in zip(ids.split(batch), mask.split(batch))])
    return (pred == y).float().mean().item()


for epoch in range(start, epochs):
    model.train()
    torch.manual_seed(4836 + epoch)
    for i, idx in enumerate(torch.randperm(size, device="cuda").split(batch)):
        optimizer.zero_grad(set_to_none=True)
        loss = nn.functional.cross_entropy(model(train[0][idx], train[1][idx]), train[2][idx])
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.)
        optimizer.step()
        scheduler.step()
        if i % 100 == 0:
            print(f"Epoch {epoch + 1}/{epochs} step {i + 1}/{steps} loss {loss.item():.4f}", flush=True)
    score = accuracy(validation)
    print("validation", score, flush=True)
    if score > best:
        best = score
        torch.save(model.state_dict(), out / "model.pt")
    torch.save(dict(epoch=epoch+1, best=best, labels=LABELS, model=model.state_dict(),
                    optimizer=optimizer.state_dict(), scheduler=scheduler.state_dict(),
                    best_model=torch.load(out / "model.pt", map_location="cpu", weights_only=True)), "next.pt")
    os.replace("next.pt", "openee-checkpoint.pt")

model.load_state_dict(torch.load(out / "model.pt", weights_only=True))
metrics = dict(validation_accuracy=best, test_accuracy=accuracy(test), epochs=epochs,
               test_clauses=len(test[2]), gpu=torch.cuda.get_device_name(), base_revision=revision)
print(metrics, flush=True)
(out / "training.json").write_text(json.dumps(metrics, indent=2))
