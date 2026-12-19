"""Train a tiny bag-of-words softmax head for circuit requests using only Python."""
import json
import math
import random
from pathlib import Path

# Phrases describe the topology. Actions, quantities and units bypass the model.
TOPICS = {
    "low": "rc low pass filter|lowpass rc|rc lpf|low pass rc network|resistor capacitor low pass|lowpass filter|passive low pass|rc lowpass filter|low pass filter|rc low pass",
    "high": "rc high pass filter|highpass rc|rc hpf|high pass rc network|resistor capacitor high pass|highpass filter|passive high pass|rc highpass filter|high pass filter|rc high pass",
    "divider": "voltage divider|resistive voltage divider|potential divider|resistor divider|dc voltage divider|two resistor voltage divider",
    "series": "resistors in series|series resistors|series resistor network|series resistor chain|resistors connected in series|series resistance",
    "parallel": "resistors in parallel|parallel resistors|parallel resistor network|parallel branches|resistors connected in parallel|parallel resistance",
    "rlc": "rlc|series rlc circuit|rlc resonance|resonant rlc network|rlc series resonance|series resonator",
    "opamp": "inverting op amp|opamp inverting amplifier|inverting amplifier|inverting operational amplifier|op amp inverter",
    "rectifier": "rectifier|transformer rectifier|led rectifier|transformer and rectifier|rectifier with led load",
    "radio": "wireless am link|am radio|am radio link|wireless microphone|am radio transmitter and receiver|wireless am transmitter",
    "noise": "noise filter|noise rc filter|noise filtering|noise signal and rc filter|rc noise filter",
    "AM": "am|amplitude modulation|am modulator|am transmitter|am receiver|am envelope detector|dsb fc|am modulator and demodulator",
    "DSB-SC": "dsb sc|dsbsc|double sideband suppressed carrier|dsb sc modulator|balanced ring modulator|dsb sc transmitter",
    "SSB": "ssb|single sideband|ssb modulator|ssb transmitter|single sideband filter|ssb demodulator",
    "VSB": "vsb|vestigial sideband|vsb modulator|vsb transmitter|vestigial sideband filter|vsb demodulator",
    "FM": "fm|frequency modulation|fm modulator|fm transmitter|fm receiver|fm varactor|fm modulation and demodulation",
    "PM": "pm|phase modulation|pm modulator|pm transmitter|pm receiver|pm varactor|pm modulation and demodulation",
    "reject": "circuit|filter|high|low|rc filter|modulation|receiver|amplifier|resistors|radio|rectifier or amplifier|op amp|digital modulator|parallel rlc|non inverting amplifier|band pass filter|am and fm|transmitter|resistor capacitor|high and low pass|pass filter|series|parallel|high pass and low pass|not am",
}
# Never add these examples to the training rows.
TEST = {
    "low": "low pass rc filter", "high": "high pass rc filter", "divider": "resistor voltage divider",
    "series": "series network of resistors", "parallel": "parallel network of resistors",
    "rlc": "series rlc resonator", "opamp": "inverting op amp amplifier", "rectifier": "transformer rectifier led",
    "radio": "wireless am radio", "noise": "rc filter for noise", "AM": "am modulation",
    "DSB-SC": "dsb sc modulation", "SSB": "ssb receiver", "VSB": "vsb receiver",
    "FM": "fm demodulator", "PM": "pm demodulator", "reject": "modulator",
}


def train():
    rng = random.Random(2048)
    labels = list(TOPICS)
    rows = [(phrase, i) for i, phrases in enumerate(TOPICS.values()) for phrase in phrases.split("|")]
    assert not set(TEST.values()).intersection(phrase for phrase, _ in rows)
    words = sorted({word for phrase, _ in rows for word in phrase.split()})
    weights = {key: [0.] * len(labels) for key in ["_", *words]}

    def features(phrase):
        return [weights["_"], *(weights[w] for w in sorted(set(phrase.split()) & weights.keys()))]

    def predict(vectors):
        logits = list(map(sum, zip(*vectors)))
        exp = [math.exp(s - max(logits)) for s in logits]
        return [p / sum(exp) for p in exp]

    for epoch in range(240):
        rng.shuffle(rows)
        for phrase, index in rows:
            vectors = features(phrase)
            probs = predict(vectors)
            for vector in vectors:
                for i, p in enumerate(probs):
                    vector[i] += 0.18 * ((i == index) - p - 0.00008 * vector[i])

    for vector in weights.values():
        vector[:] = [round(v, 4) for v in vector]
    correct = 0
    for label, phrase in TEST.items():
        probs = predict(features(phrase))
        guess = labels[probs.index(max(probs))]
        correct += guess == label
        print(phrase, guess, round(max(probs), 3))
    print(f"{len(rows)} training phrases, {correct}/{len(TEST)} held-out topology labels")
    dest = Path(__file__).with_name("circuit-weights.json")
    dest.write_text(json.dumps(dict(labels=labels, weights=weights), indent=None, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    train()
