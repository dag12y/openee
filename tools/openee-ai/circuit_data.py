"""Prompt generator for the browser circuit encoder. No user documents are used."""
import json
import random
import re
from pathlib import Path

# The submitter supplies the existing training dictionary without executing its trainer.
if "TOPICS" not in globals():
    import ast
    source = Path(__file__).with_name("train_circuits.py").read_text()
    TOPICS = ast.literal_eval(next(n.value for n in ast.parse(source).body
                                  if isinstance(n, ast.Assign) and n.targets[0].id == "TOPICS"))

BASE = "google/bert_uncased_L-2_H-128_A-2"
REVISION = "30b0a37ccaaa32f332884b96992754e246e48c5f"
ORIGINAL_TOPICS = TOPICS.copy()
TOPICS.update({
    "half": "half wave rectifier|half-wave rectifier|single diode rectifier|one diode rectifier|half wave rectifer|half wave diode rectifier|half wave rectification|hwr|half wave ac to dc converter",
    "bridge": "bridge rectifier|full wave rectifier|full-wave bridge rectifier|four diode bridge rectifier|full wave rectifer|diode bridge|4 diode bridge|full bridge rectifier|bridge rectification|full wave bridge rectifier using four diodes|full wave ac to dc converter",
    "ratio": "voltage divider from|voltage divider that converts|potential divider for|resistive divider from|divider to drop|voltage divder from|divider from|voltage divider to reduce|divider for",
    "rl-low": "rl low pass filter|low pass rl|rl lpf|resistor inductor low pass filter|rl lowpass|low pass rl filter",
    "rl-high": "rl high pass filter|high pass rl|rl hpf|resistor inductor high pass filter|rl highpass|high pass rl filter",
    "led": "led circuit|led with a series resistor|led indicator|light emitting diode circuit|red led|led and current limiting resistor|led with a resistor|led indicator circuit",
    "scope": "add an oscilloscope across the load|connect a scope across the load|probe the output with a scope|put a scope across the load|add a scope to the output|attach an oscilloscope across",
    "smooth": "add a smoothing capacitor|reduce the ripple with a capacitor|add a cap to reduce ripple|add a capacitor across the load|smooth the output with a capacitor|add a capacitor to reduce ripple|put a smoothing cap across",
    "replace": "replace|change|swap|set|update",
})
TOPICS["low"] += "|rc low pass|low pass rc filter|rc low pass fliter|low pass rc circuit|filter out high frequencies|remove high frequencies|rc lowpass"
TOPICS["high"] += "|rc high pass|high pass rc filter|rc high pass fliter|high pass rc circuit|filter out low frequencies|block dc with an rc filter|rc highpass"
TOPICS["reject"] += "|not a bridge rectifier|half wave using four diodes|a buck converter|full wave center tapped rectifier|delete all wires|am or fm transmitter|no rectifier|bridge or half wave rectifier|bridge rectifier and delete everything|step up converter|half bridge inverter|rc bandpass|don't change r1|no led circuit|non inverting op amp|rectifier without a load|transformerless mains supply"
TOPICS["parallel"] += "|parallel resistor circuit|resistors wired in parallel|parallel network of resistors"
TOPICS["series"] += "|series network of resistors|resistors wired in series|resistor string"
TOPICS["divider"] += "|voltage divder|resistive divider|dc divider"
TOPICS["rlc"] += "|rlc resonator|rlc series circuit|series rlc filter"
TOPICS["opamp"] += "|inverting opamp|inverting op amp amplifier"
LABELS = sorted(TOPICS)

# Predictions describe nets in catalogue pin order, independent of screen positions.
NETS = {
    "half": ["ac_source in 0", "diode in out", "resistor out 0"],
    "bridge": ["ac_source in ret", "diode in out", "diode ret out", "diode 0 in",
               "diode 0 ret", "resistor out 0"],
    "ratio": ["dc_source in 0", "resistor in out", "resistor out 0"],
    "rl-low": ["ac_source in 0", "inductor in out", "resistor out 0"],
    "rl-high": ["ac_source in 0", "resistor in out", "inductor out 0"],
    "led": ["dc_source in 0", "resistor in out", "led out 0"],
}
COMMON = ["ground 0", "voltmeter out 0"]
CAP, SCOPE = "capacitor out 0", "oscilloscope out 0"
ROWS = sorted({*COMMON, CAP, SCOPE, *(x for group in NETS.values() for x in group)})
FRAMES = [
    ["", "draw a ", "design a ", "make me a ", "please build a ", "sketch a ", "i need a ",
     "wire up a ", "can you draw a ", "create a ", "draw me a ", "build a ", "show me a "],
    ["could you sketch a ", "please make me a ", "i'd like a "],
    ["can you put together a ", "i want a ", "could you build me a "],
]


def normalize(s):
    s = s.lower().replace("µ", "u").replace("μ", "u").replace("ω", "ohm")
    return " ".join(re.sub(r"\d*\.?\d+", " value ", s).split())


def generate_circuits(*, raw=False):
    rng = random.Random(7539)
    pick = rng.choice
    seen = set()
    for split, size in enumerate([50000, 2500, 2500]):
        data = []
        for _ in range(size * 80):
            if len(data) == size:
                break
            label = pick(LABELS + list(NETS) * 2 + ["reject"] * 4)
            text = pick(TOPICS[label].split("|"))
            prefix = pick(FRAMES[split])
            suffix = pick(["", " please", " for me", " for my lab", " thanks", " please!", " now"])
            options, rows = [], []
            if label == "ratio":
                text += pick([" 12 V to 5 V", " 9 volts down to 3 volts", " 24V to 3.3V"])
            if label in NETS:
                rows = COMMON + NETS[label]
                if label in ("half", "bridge", "ratio") and rng.random() < .5:
                    rows.append(CAP)
                    options.append(pick(["a smoothing capacitor", "a filter cap", "a capacitor to reduce ripple",
                                         "a 220 uF capacitor", "a cap", "a 47uf smoothing capacitor", "a capaciter"]))
                if rng.random() < .5:
                    rows.append(SCOPE)
                    options.append(pick(["an oscilloscope", "a scope", "a scope across the load", "an output scope"]))
                if rng.random() < .55:
                    options.append(pick(["2 kohms", "a 1 kΩ resistor", "a 470 ohm load", "330 ohms", "2kΩ load"]))
                if label != "ratio" and rng.random() < .5:
                    options.append(pick(["9 V", "12 volts", "a 5v source", "a 6 volt supply"]))
                if label.startswith("rl") and rng.random() < .65:
                    options.append(pick(["10 mH", "a 5 mh inductor"]))
                if label in ("half", "bridge", "rl-low", "rl-high") and rng.random() < .4:
                    options.append(pick(["50 Hz", "1 kHz", "60hz"]))
            elif label in ("replace", "scope", "smooth"):
                prefix = pick([["", "please ", "can you ", "could you ", "pls "],
                               ["will you ", "kindly "], ["would you ", "help me " ]][split])
                if label == "replace":
                    text += pick([" R1", " R2", " C1", " L1"]) + pick([" with ", " to ", " for "]) + pick(
                        ["a 10 kΩ resistor", "220 ohms", "4.7 uf", "a 10 mH inductor", "100 nF"])
                elif text.endswith("across"):
                    text += pick([" R2", " R1", " the load"])
                elif label == "smooth" and rng.random() < .4:
                    text = text.replace("a capacitor", "a 220 uF capacitor")
            elif label in ("low", "high", "rlc", "series", "parallel", "divider"):
                if label in ("series", "parallel") and "resistors" in text:
                    text = pick(["two ", "three ", "4 ", ""]) + text
                if rng.random() < .55:
                    options.append(pick(["R1 = 1 kΩ", "a 10k resistor", "a 1 kohm resistor", "5 V"]))
                if label in ("low", "high", "rlc") and rng.random() < .6:
                    options.append(pick(["100 nF", "C = 1 uF", "a 10 nf capacitor"]))
                if label in ("low", "high") and not options:
                    text += pick(["", " at 1 kHz", " with a cutoff of 500 Hz"])
            if options:
                rng.shuffle(options)
                text += pick([" with ", " using "]) + pick([" and ", ", "]).join(options)
            if label not in ("reject","scope","smooth","replace") and rng.random() < .3:
                prefix += pick(["simple ", "basic ", "schematic of a ", "diagram of a "])
            sentence = normalize(prefix + text + suffix)
            if sentence in seen:
                continue
            seen.add(sentence)
            data.append((prefix + text + suffix if raw else sentence, label, rows))
        assert len(data) == size
        yield data
