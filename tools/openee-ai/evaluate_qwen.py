"""Compare raw predictions on the same probes. No inference result edits a circuit."""
import json
from pathlib import Path
import sys

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

from circuit_data import LABELS, ROWS, normalize
from qwen_data import expanded


def score(cases, answers):
    counts = dict(intent=0, exact=0, rejected=0, negatives=0, graphs=0, graph_exact=0)
    for (_, label, rows), output in zip(cases, answers, strict=True):
        lines = output.strip().splitlines()
        intent = lines[0] if lines else ''
        counts['intent'] += int(label == intent)
        match = label == intent and sorted(rows) == sorted(lines[1:])
        counts['exact'] += int(match)
        if label == 'reject':
            counts['negatives'] += 1
            counts['rejected'] += int(match)
        if rows:
            counts['graphs'] += 1
            counts['graph_exact'] += int(match)
    return dict(total=len(cases), **counts)


def bert(cases, root):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    sess = ort.InferenceSession(str(root/'controller.onnx'), opts, providers=['CPUExecutionProvider'])
    tok = Tokenizer.from_file(str(root/'tokenizer.json'))
    answers = []
    for text, _, _ in cases:
        ids = np.array([tok.encode(normalize(text)).ids], dtype=np.int64)
        y = sess.run(None,dict(input_ids=ids,attention_mask=np.ones_like(ids)))[0][0]
        label = LABELS[y[:len(LABELS)].argmax()]
        answers.append('\n'.join([label]+[r for r,v in zip(ROWS,y[len(LABELS):],strict=True) if v>0]))
    return answers


def q4(cases, root, proposals):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    sess = ort.InferenceSession(str(root/'sandbox.onnx'), opts, providers=['CPUExecutionProvider'])
    tok = Tokenizer.from_file(str(root/'tokenizer.json'))
    info = json.loads((root/'sandbox.json').read_text())
    output = []
    for i,(text,_,_) in enumerate(cases):
        ids = np.array(tok.encode(info['prefix']+text+info['suffix']).ids, dtype=np.int64)
        # Speculative verification of the remote model's predictions. A candidate
        # token is accepted only when the causal graph independently selects it.
        # On disagreement resume greedy decoding from the first differing token.
        proposal = tok.encode(proposals[i], add_special_tokens=False).ids[:79]
        tokens, offset = [], 0
        ids = np.concatenate([ids, np.asarray(proposal, dtype=np.int64)])
        cache = {'past_'+key+str(layer):np.zeros((2,1,0,64),np.float32)
                 for layer in range(24) for key in 'kv'}
        while len(tokens) < 80:
            pos = np.arange(offset,offset+len(ids),dtype=np.int64)
            total = offset+len(ids)
            readout = np.arange(len(ids)-len(proposal)-1,len(ids),dtype=np.int64)
            mask = np.triu(np.full((len(ids),total),-1e4,dtype=np.float32), offset+1)
            logits,choices,*new = sess.run(None,dict(input_ids=ids,positions=pos,mask=mask,
                                                   readout=readout,**cache))
            assert np.isfinite(logits).all() and choices[0] == logits.argmax()
            for j, predicted in enumerate(choices):
                token = int(predicted)
                if token == info['eos']:
                    break
                tokens.append(token)
                if j == len(proposal) or token != proposal[j]:
                    break
            if token == info['eos']:
                break
            offset += int(readout[j])+1
            cache = {key:arr[:,:,:offset,:] for key,arr in zip(cache,new,strict=True)}
            proposal = []
            ids = np.array([token],dtype=np.int64)
        output.append(tok.decode(tokens))
        if i == 0:
            print('First response',repr(output[-1]),flush=True)
    return output


if __name__ == '__main__':
    adapter = Path(sys.argv[1])
    generated = expanded()
    for group in ['manual','independent','synthetic']:
        raw = json.loads((adapter/(group+'.json')).read_text())
        cases, trained = zip(*raw)
        assert list(cases) == json.loads(json.dumps(generated[group]))
        outputs = dict(bert=bert(cases,Path('../../public/assets/circuit-ai-v1')),kaggle=trained)
        if len(sys.argv) > 2:
            outputs['q4'] = q4(cases,Path(sys.argv[2]),trained)
        summary = {k:score(cases,v) for k,v in outputs.items()}
        print(group,summary,flush=True)
        (adapter/(group+'-evaluation.json')).write_text(json.dumps(dict(scores=summary,outputs=outputs),indent=2))
