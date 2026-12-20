"""Attach the sandbox adapter and emit a bounded Qwen2.5-0.5B ONNX decoder.

Single-sequence, eager grouped-query attention with per-layer KV caches. Store
the tied embedding / output matrix only once. All dense weights have symmetric
blockwise int4 codes, scales are float32. No model code is loaded from the Hub.
"""
import json
from pathlib import Path
import shutil
import sys

import numpy as np
import onnx
from onnx import helper as h, TensorProto as T, numpy_helper
from safetensors import safe_open
import torch
from transformers import AutoTokenizer

from qwen_data import BASE, REVISION, SYSTEM

BLOCK = 64
CONTEXT = 256


class Decoder:
    def __init__(self, base, adapter):
        self.base, self.adapter = base, adapter
        self.nodes, self.weights, self.inputs, self.outputs = [], [], [], []
        self.used = set()

    def constant(self, array):
        name = 'c'+str(len(self.weights))
        self.weights.append(numpy_helper.from_array(np.asarray(array), name))
        return name

    def op(self, kind, *args, name=None, **attrs):
        output = name or 'x'+str(len(self.nodes))
        inputs = [x if isinstance(x, str) else self.constant(x) for x in args]
        self.nodes.append(h.make_node(kind, inputs, [output], **attrs))
        return output

    def input(self, name, shape, dtype=T.FLOAT):
        self.inputs.append(h.make_tensor_value_info(name, dtype, shape))
        return name

    def weight(self, name):
        return self.base.get_tensor(name+'.weight').float()

    def pack(self, name):
        # Quantize per output channel in blocks along the input axis. Low nibble first.
        parts, scales = [], []
        rows = self.base.get_slice(name+".weight").get_shape()[0]
        for start in range(0, rows, 4096):
            x = self.base.get_slice(name+'.weight')[start:start+4096].float()
            x = x.reshape(len(x), -1, BLOCK)
            s = (x.abs().amax(2)/7).clamp_min(1e-10)
            q = (x / s.unsqueeze(-1)).round().add_(8).byte()
            parts.append((q[:,:,::2] | (q[:,:,1::2] << 4)).numpy())
            scales.append(s.numpy())
        packed = np.concatenate(parts)
        return self.constant(packed), self.constant(np.concatenate(scales)), packed.shape[1]*BLOCK, rows

    def matmul(self, x, weights):
        w, scale, k, n = weights
        return self.op('MatMulNBits', x, w, scale, domain='com.microsoft', K=k, N=n, bits=4, block_size=BLOCK)

    def dense(self, x, name):
        y = self.matmul(x, self.pack(name))
        # Add the trained low-rank update after the int4 matrix multiply. Rounding
        # the merged matrix a second time can erase most of the learned changes.
        key = 'base_model.model.'+name
        a, b = key+'.lora_A.weight', key+'.lora_B.weight'
        if a in self.adapter.keys():
            hidden = self.op('MatMul', x, self.adapter.get_tensor(a).float().T.numpy())
            delta = self.op('MatMul', hidden, (self.adapter.get_tensor(b).float().T*2).numpy())
            y = self.op('Add', y, delta)
            self.used.update([a,b])
        if name+'.bias' in self.base.keys():
            y = self.op('Add', y, self.base.get_tensor(name+'.bias').float().numpy())
        return y

    def norm(self, x, name):
        op = self.op
        mean = op('ReduceMean', op('Mul', x, x), axes=[-1], keepdims=1)
        rms = op('Sqrt', op('Add', mean, np.float32(1e-6)))
        return op('Mul', op('Div', x, rms), self.weight(name).numpy())

    def cache(self, x, key):
        old = self.input('past_'+key, [2,1,'past',64])
        self.outputs.append(h.make_tensor_value_info('present_'+key, T.FLOAT, [2,1,'total',64]))
        return self.op('Concat', old, x, axis=2, name='present_'+key)

    def build(self):
        op = self.op
        ids = self.input('input_ids', ['tokens'], T.INT64)
        positions = self.input('positions', ['tokens'], T.INT64)
        mask = self.input('mask', ['tokens','total'])
        tied = self.pack('model.embed_tokens')
        codes = op('Cast', op('Gather', tied[0], ids), to=T.INT32)
        codes = op('Unsqueeze', codes, [-1])
        pairs = op('Concat', op('Mod', codes, np.int32(16)), op('Div', codes, np.int32(16)), axis=-1)
        groups = op('Cast', op('Reshape', pairs, [-1,896//BLOCK,BLOCK]), to=T.FLOAT)
        scales = op('Unsqueeze', op('Gather', tied[1], ids), [-1])
        x = op('Reshape', op('Mul', op('Sub', groups, np.float32(8)), scales), [-1,896])
        freqs = np.outer(np.arange(CONTEXT), 1e6**(-np.arange(0,64,2)/64))
        angles = np.tile(freqs, 2).astype('float32')
        cos = op('Gather', np.cos(angles), positions)
        sin = op('Gather', np.sin(angles), positions)

        def rotate(t):
            right = op('Slice', t, [32], [64], [-1])
            left = op('Slice', t, [0], [32], [-1])
            swap = op('Concat', op('Neg', right), left, axis=-1)
            return op('Add', op('Mul', t, cos), op('Mul', swap, sin))

        for i in range(24):
            layer = 'model.layers.'+str(i)+'.'
            z = self.norm(x, layer+'input_layernorm')

            def project(key, repeats):
                projection = self.dense(z, layer+'self_attn.'+key+'_proj')
                return op('Transpose', op('Reshape', projection, [-1,2,repeats,64]), perm=[1,2,0,3])

            q = rotate(project('q',7))
            k = self.cache(rotate(project('k',1)), 'k'+str(i))
            v = self.cache(project('v',1), 'v'+str(i))
            scores = op('MatMul', q, op('Transpose', k, perm=[0,1,3,2]))
            probs = op('Softmax', op('Add', op('Mul',scores,np.float32(.125)),mask), axis=-1)
            y = op('Transpose', op('MatMul',probs,v), perm=[2,0,1,3])
            x = op('Add', x, self.dense(op('Reshape',y,[-1,896]),layer+'self_attn.o_proj'))
            z = self.norm(x,layer+'post_attention_layernorm')
            gate = self.dense(z,layer+'mlp.gate_proj')
            up = self.dense(z,layer+'mlp.up_proj')
            hidden = op('Mul', op('Mul',gate,op('Sigmoid',gate)), up)
            x = op('Add', x, self.dense(hidden,layer+'mlp.down_proj'))

        # Single next-token generation or simultaneous causal checks of a proposed continuation.
        readout = self.input('readout', ['checks'], T.INT64)
        states = self.norm(op('Gather',x,readout), 'model.norm')
        logits = self.matmul(states,tied)
        op('Gather',logits,[0],name='logits')
        op('ArgMax',logits,axis=-1,keepdims=0,name='choices')
        self.outputs.insert(0,h.make_tensor_value_info('logits',T.FLOAT,[1,tied[3]]))
        self.outputs.insert(1,h.make_tensor_value_info('choices',T.INT64,['checks']))
        assert self.used == set(self.adapter.keys()) and len(self.used) == 192
        graph = h.make_graph(self.nodes,'sandbox-qwen',self.inputs,self.outputs,self.weights)
        return h.make_model(graph, ir_version=10, opset_imports=[h.make_opsetid('',17),h.make_opsetid('com.microsoft',1)])


def export(base, adapter, dest):
    tok = AutoTokenizer.from_pretrained(base)
    cfg = json.loads((adapter/'adapter_config.json').read_text())
    assert cfg['base_model_name_or_path'] == BASE and cfg['lora_alpha']/cfg['r'] == 2
    training = json.loads((adapter/'training.json').read_text())
    assert training['block'] == BLOCK
    assert training['revision'] == REVISION and training['system'] == SYSTEM
    model_config = json.loads((base/'config.json').read_text())
    assert model_config['tie_word_embeddings'] and model_config['hidden_size'] == 896
    dest.mkdir(parents=True, exist_ok=True)
    with safe_open(base/'model.safetensors', framework='pt') as weights, \
            safe_open(adapter/'adapter_model.safetensors', framework='pt') as delta:
        model = Decoder(weights,delta).build()
        onnx.save(model,dest/'sandbox.onnx')
    del model
    onnx.checker.check_model(str(dest/'sandbox.onnx'))
    # Serialize prompt delimiters once so the browser does not need a template interpreter.
    chat = tok.apply_chat_template([dict(role='system',content=SYSTEM),dict(role='user',content='{request}')],
                                   tokenize=False, add_generation_prompt=True)
    prefix,suffix = chat.split('{request}')
    info = dict(prefix=prefix,suffix=suffix,eos=tok.eos_token_id,context=CONTEXT,
                base=BASE,revision=REVISION,bytes=(dest/'sandbox.onnx').stat().st_size)
    (dest/'sandbox.json').write_text(json.dumps(info,indent=2))
    for file in ('tokenizer.json','tokenizer_config.json','LICENSE'):
        shutil.copyfile(base/file,dest/file)
    print('Decoder bytes',info['bytes'])


if __name__ == '__main__':
    export(*map(Path,sys.argv[1:]))
