"""Export a Kaggle checkpoint and compare full and compressed ONNX predictions."""
import json
from pathlib import Path
import shutil
import sys
from time import perf_counter

import numpy as np
import onnxruntime as ort
import torch
from safetensors.torch import load_file
from transformers import BertConfig, BertTokenizerFast

from circuit_data import LABELS, ROWS, generate_circuits
from circuit_encoder import BertModel, CircuitEncoder
from quantize import quantize

src, dest = map(Path, sys.argv[1:])
dest.mkdir(parents=True, exist_ok=True)
assert json.loads((src / "schema.json").read_text()) == dict(labels=LABELS, rows=ROWS)
cfg = BertConfig.from_pretrained(src)
cfg._attn_implementation = "eager"
k = len(LABELS)
model = CircuitEncoder(BertModel(cfg, add_pooling_layer=False), k, len(ROWS))
model.load_state_dict(load_file(src / "model.safetensors"))
model.eval()
fp, small = src / "float.onnx", dest / "controller.onnx"
example = torch.ones((2, 48), dtype=torch.long)
torch.onnx.export(model, (example, example.clone()), fp, opset_version=17, dynamo=False,
                  input_names=["input_ids", "attention_mask"], output_names=["logits"],
                  dynamic_axes={"input_ids": {0: "batch", 1: "sequence"},
                                "attention_mask": {0: "batch", 1: "sequence"}, "logits": {0: "batch"}})
quantize(fp, small, cfg.vocab_size)
files = ["schema.json", "tokenizer.json", "tokenizer_config.json"]
for name in files + ["training.json"]:
    shutil.copyfile(src / name, dest / name)

tok = BertTokenizerFast.from_pretrained(src)
_, _, test = generate_circuits()
ids = tok([p for p, _, _ in test], padding=True, truncation=True, max_length=48,
          return_token_type_ids=False, return_tensors="np")
labels = np.array([LABELS.index(label) for _, label, _ in test])
nets = np.array([[row in rows for row in ROWS] for _, _, rows in test])
options = ort.SessionOptions()
options.intra_op_num_threads = 3


def benchmark(path):
    session = ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])
    inputs = {name: x[:1] for name, x in ids.items()}
    session.run(None, inputs)
    start = perf_counter()
    for _ in range(100):
        session.run(None, inputs)
    ms = (perf_counter() - start) * 10
    y = np.concatenate([session.run(None, {key: x[i:i+32] for key, x in ids.items()})[0]
                        for i in range(0, len(test), 32)])
    assert np.isfinite(y).all()
    correct = y[:, :k].argmax(1) == labels
    rows = ((y[:, k:] > 0) == nets).all(1)
    return dict(bytes=path.stat().st_size, mean_ms=round(ms, 3), intent=correct.mean(),
                graph=rows[nets.any(1)].mean(), exact=(correct & rows).mean(),
                reject=correct[labels == LABELS.index("reject")].mean())


report = dict(count=len(test), graph_count=int(nets.any(1).sum()), float32=benchmark(fp),
              int8=benchmark(small), download_bytes=small.stat().st_size + sum((dest/f).stat().st_size for f in files))
print(json.dumps(report, indent=2))
(dest / "evaluation.json").write_text(json.dumps(report, indent=2) + "\n")
