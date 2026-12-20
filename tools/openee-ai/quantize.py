import numpy as np
import onnx


def quantize(fp, quantized, vocab_size):
    # Keep activations in float. Per-column weight scales avoid sacrificing small
    # weights in the presence of large outliers. Embeddings use a scale per token.
    graph = onnx.load(fp)
    ops = []
    for tensor in list(graph.graph.initializer):
        if len(tensor.dims) != 2 or min(tensor.dims) < 32:
            continue
        name = tensor.name
        w = onnx.numpy_helper.to_array(tensor)
        axis = 0 if tensor.dims[0] == vocab_size else 1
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
