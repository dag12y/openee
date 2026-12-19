"""Build reproducible command splits. The encoder sees one normalized clause at a time."""
import json
import random
import re
from pathlib import Path

if "VOCAB" not in globals():
    VOCAB = json.loads(Path(__file__).with_name("vocabulary.json").read_text())

RANGES = {
    "fcHz": (4500, 15000, "Hz"), "fmHz": (200, 2400, "Hz"),
    "AmV": (.2, 2, "V"), "mu": (.1, 1.6, ""), "deltaFHz": (200, 5000, "Hz"),
    "kpRadPerV": (.2, 3, "rad/V"), "vestigeRatio": (.1, .5, ""),
    "txPowerW": (1, 100, "W"), "noiseLevel": (0, .25, ""),
    "rxTuningFreqHz": (4500, 15000, "Hz"), "rxVolume": (0, 1, ""),
    "localPhaseErrorDeg": (0, 180, "degrees"),
}
# Split by whole request frames before instantiating slots. No clause crosses partitions.
FRAMES = [
    ("|please |can you |let's |hey |pls |could you |i want to |ok |help me |now |just ",
     "| please| now| for me| in commworld| pls| for this lab| right now| thanks| in the simulation"),
    ("would you mind helping me |for the demo |i need you to |kindly ", "| for practice| today"),
    ("for my lab |could we |i'd like you to |for this test ", "| this time| for class"),
]
NEGATIVES = [
    "switch to qam|delete the app|set frequency to 10 khz|what is fm|explain noise|send email|set the speed|enable digital modulation|turn it on|better reception|show weather|change the color|record me|enable qpsk|jam the radio|simulate interference|use bluetooth|open a file|more|help|increase frequency|raise amplitude or power|make coffee|fix the signal|set snr to 10 db|don't reset|turn on wifi|add a tower|set bit rate|write code",
    "enable fsk|define modulation|export a pdf|make it nicer|set frequency|create a receiver|run python|lower it or reset|open maps|hide the car",
    "use bpsk|how does am work|add an interferer|start a video|turn on gps|adjust the frequency|change antenna height|download music|do not undo|improve things",
]
LABELS = sorted([*VOCAB, "reject"])


def normalize(text):
    return re.sub(r"[-+]?(?:\d*\.\d+|\d+)", " value ", text.lower()).strip().replace("  ", " ")


def generate():
    rng = random.Random(4836)
    pick = rng.choice
    seen = set()
    for split, count in enumerate((20000, 1200, 1200)):
        prefix, suffix = [s.split("|") for s in FRAMES[split]]

        def clause():
            label = pick(LABELS)
            if rng.random() < .09:
                label = "reject"
            target = pick(VOCAB.get(label, NEGATIVES[split]).split("|"))
            name = pick(["", "the "]) + target
            invalid = label == "reject"
            if label in RANGES and rng.random() < .62:
                low, high, unit = RANGES[label]
                invalid = rng.random() < .08
                value = high * 2 + 1 if invalid else rng.uniform(low, high)
                value = round(value, 3 if high <= 3 else 0)
                if unit == "Hz" and rng.random() < .5:
                    unit, value = "kHz", value / 1000
                if label == "rxVolume" and rng.random() < .4:
                    unit, value = "%", value * 100
                val = f"{value:g}{pick([' ', ''])}{unit}".strip()
                text = pick(["set ", "change ", "make ", "adjust ", "", "put "]) + name + pick([" to ", " at ", " = ", " "]) + val
            elif label in RANGES or label == "context":
                text = pick(["increase ", "decrease ", "double ", "raise ", "lower ", "boost ", "reduce ", "halve ", "turn up ", "turn down "]) + name
                if label == "noiseLevel" and rng.random() < .5:
                    text = pick(["add more ", "more ", "less ", "add "]) + target
            elif label.startswith("rx.") or label == "tune":
                if label == "tune" or rng.random() < .45:
                    text = pick(["tune ", "match ", "sync "]) + name + pick([" to the transmitter", " to carrier", " to the carrier", " to the station"])
                else:
                    text = pick(["select ", "use ", "switch to ", "listen to "]) + name
            elif label.startswith("layer.") or label == "awgn":
                text = pick(["enable ", "disable ", "turn on ", "turn off ", "show ", "hide "]) + name
            elif label.startswith(("scheme.", "source.", "side.")):
                text = pick(["switch to ", "use ", "select ", "set ", "try ", "go to ", ""]) + target
            elif label.startswith("experiment."):
                text = pick(["run ", "show me ", "show ", "load ", "demonstrate ", "start "]) + name
            elif label in ("undo", "reset", "exit", "reject", "camera.follow-car"):
                text = target
            else:
                text = pick(["show ", "show me ", "open ", "go to ", "use ", "switch to ", ""]) + target
            return pick(prefix) + text + pick(suffix), label, invalid

        rows = []
        while len(rows) < count:
            parts = [clause() for _ in range(pick([1, 1, 1, 1, 2, 2, 3]))]
            labels = [p[1] for p in parts]
            if len(set(labels)) < len(parts) or len(parts) > 1 and any(
                s in ("undo", "reset", "context") or s.startswith("experiment.") for s in labels
            ):
                continue
            texts = [p[0] for p in parts]
            keys = [normalize(t) for t in texts]
            if any(key in seen for key in keys):
                continue
            seen.update(keys)
            rows.append(dict(command=pick([" and ", ", ", " then "]).join(texts),
                             clauses=texts, labels=labels, invalid=any(p[2] for p in parts)))
        yield rows


if __name__ == "__main__" and "KERNEL" not in globals():
    import sys
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for name, rows in zip(("train", "validation", "test"), generate()):
        (out / f"{name}.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
        print(name, len(rows), sum(len(r["labels"]) for r in rows))
