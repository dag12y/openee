"""Export the selected checkpoint, then evaluate weight-only int8 ONNX on unseen clauses."""
import json
from pathlib import Path
import shutil
import sys

import numpy as np
import onnx
import onnxruntime as ort
import torch

from transformers import AutoTokenizer, T5Config
from dataset import LABELS, RANGES, generate, normalize
from model import Controller, T5EncoderModel

src, dest = map(Path, sys.argv[1:])
dest.mkdir(exist_ok=True)
assert json.loads((src / "labels.json").read_text()) == LABELS
config = T5Config.from_pretrained(src)
model = Controller(T5EncoderModel(config), len(LABELS))
model.load_state_dict(torch.load(src / "model.pt", weights_only=True, map_location="cpu"))
model.eval()
tokenizer = AutoTokenizer.from_pretrained(src)
for name in ("tokenizer.json", "tokenizer_config.json", "special_tokens_map.json",
             "training.json", "config.json", "labels.json"):
    shutil.copyfile(src / name, dest / name)

fp = src / "float.onnx"
quantized = dest / "controller.onnx"
example = torch.ones((2, 40), dtype=torch.long)
torch.onnx.export(model, (example, example.clone()), fp, opset_version=17, dynamo=False,
                  input_names=["input_ids", "attention_mask"], output_names=["logits"],
                  dynamic_axes={"input_ids": {0: "batch", 1: "sequence"},
                                "attention_mask": {0: "batch", 1: "sequence"}, "logits": {0: "batch"}})
# Keep activations in float. Per-column weight scales avoid sacrificing small
# weights in the presence of large outliers. Embeddings use a scale per token.
graph = onnx.load(fp)
ops = []
for tensor in list(graph.graph.initializer):
    if len(tensor.dims) != 2 or min(tensor.dims) < 32:
        continue
    name = tensor.name
    w = onnx.numpy_helper.to_array(tensor)
    axis = 0 if tensor.dims[0] == config.vocab_size else 1
    scale = np.maximum(np.max(np.abs(w), axis=1-axis) / 127, np.float32(1e-12))
    quant = np.rint(w / np.expand_dims(scale, 1-axis)).astype(np.int8)
    graph.graph.initializer.remove(tensor)
    inputs = []
    for suffix, array in (("_int8", quant), ("_scale", scale), ("_zero", np.zeros_like(scale, dtype=np.int8))):
        inputs.append(name + suffix)
        graph.graph.initializer.append(onnx.numpy_helper.from_array(array, name+suffix))
    ops.append(onnx.helper.make_node("DequantizeLinear", inputs, [name], axis=axis))
for op in reversed(ops):
    graph.graph.node.insert(0, op)
onnx.save(graph, quantized)
del graph
onnx.checker.check_model(str(quantized))
options = ort.SessionOptions()
options.intra_op_num_threads = 4
sess = ort.InferenceSession(str(quantized), options, providers=["CPUExecutionProvider"])
results = {}
for name, rows in zip(("train", "validation", "test"), generate()):
    if name == "train":
        continue
    texts = [normalize(c) for r in rows for c in r["clauses"]]
    gold = np.array([LABELS.index(t) for r in rows for t in r["labels"]])
    logits = []
    for start in range(0, len(texts), 32):
        x = tokenizer(texts[start:start+32], padding=True, max_length=40,
                      truncation=True, return_tensors="np")
        logits.append(sess.run(None, dict(x))[0])
    scores = np.concatenate(logits)
    pred = scores.argmax(1)
    match = pred == gold
    reject = gold == LABELS.index("reject")
    fields = np.array([LABELS[i] in RANGES for i in gold])
    # The operation family is coarser than the specific control/target.
    intents = ["numeric" if label in RANGES else label.split(".")[0] for label in LABELS]
    intent_match = np.array([intents[a] == intents[b] for a, b in zip(pred, gold)])
    grouped = np.split(match, np.cumsum([len(r["labels"]) for r in rows])[:-1])
    results[name] = {
        "clauses": len(gold), "commands": len(rows), "target_accuracy": float(match.mean()),
        "valid_label_rate": float(np.isfinite(scores).all(axis=1).mean()),
        "intent_accuracy": float(intent_match.mean()),
        "parameter_accuracy": float(match[fields].mean()),
        "reject_recall": float(match[reject].mean()),
        "multi_target_accuracy": float(np.mean([g.all() for g in grouped if len(g) > 1])),
    }
results["download_bytes"] = {k: (dest/k).stat().st_size for k in
                             ("controller.onnx", "tokenizer.json", "tokenizer_config.json", "labels.json")}
print(json.dumps(results, indent=2))
(dest / "evaluation.json").write_text(json.dumps(results, indent=2))
