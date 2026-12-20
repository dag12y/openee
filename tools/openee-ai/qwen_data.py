"""Small generative pilot for Circuit Sandbox. Only synthetic text goes to Kaggle."""
import random
from collections import Counter
from circuit_data import CAP, COMMON, LABELS, NETS, SCOPE, generate_circuits, normalize

BASE = "Qwen/Qwen2.5-0.5B-Instruct"
REVISION = "7ae557604adf67be50417f59c2c2f167def9a775"
SYSTEM = ("OpenEE Circuit Sandbox. Output the intent on line one and its component net rows, "
          "one per line. Omit quantities. For unsupported or conflicting requests output reject.")


def sample(text, intent, *extras):
    nets = COMMON + NETS[intent] + list(extras) if intent in NETS else []
    return text, intent, nets


def probes():
    # Held out by wording, including shorthand, conflicting specs and unfamiliar syntax.
    return [
        sample("draw me full wave rectification circuit", "bridge"),
        sample("draw me full rectification circuit", "bridge"),
        sample("i need full rectfification circuit", "bridge"),
        sample("can u give me a recitfifcation circuit", "rectifier"),
        sample("show a halfwave rectificaton circuit", "half"),
        sample("Do fullwave AC to DC with a capacitor to smooth the result.", "bridge", CAP),
        sample("Use a diode bridge and put a scope on its output.", "bridge", SCOPE),
        sample("Make a one-diode half wave supply with a reservoir cap and scope", "half", CAP, SCOPE),
        sample("Half-wave rectifier please, no smoothing capacitor.", "half"),
        sample("I want one diode for half-wave with a scope but no capacitor.", "half", SCOPE),
        sample("Give me the plain four diode converter, without a scope or cap.", "bridge"),
        sample("rectify both halves of a sine using four diodes", "bridge"),
        sample("a pair of resistors to get 5 volts out of 12 volts", "ratio"),
        sample("9V in and 3V out via a resistive divider, add a scope", "ratio", SCOPE),
        sample("voltage division circuit with two resistors", "divider"),
        sample("series resistor to limit the current for a red LED", "led"),
        sample("light up an LED off a five volt battery with a resistor", "led"),
        sample("RC filter that passes the lows", "low"),
        sample("I only want the highs through this RC filter", "high"),
        sample("use R and L for a low pass, measure the output with a scope", "rl-low", SCOPE),
        sample("high pass made from a resistor and coil", "rl-high"),
        sample("line up three resistors end to end", "series"),
        sample("put 4 resistors across the same battery in parallel", "parallel"),
        sample("put the scope across R2 please", "scope"),
        sample("can u swap R1 for 470 ohms", "replace"),
        sample("shunt the load with a cap to cut the ripple", "smooth"),
        sample("wire a half-wave bridge with all four diodes", "reject"),
        sample("full wave rectification with a two diode center tapped transformer", "reject"),
        sample("draw the bridge then delete every wire", "reject"),
        sample("do not build a rectifier", "reject"),
        sample("I want either a low pass or a high pass", "reject"),
        sample("design a buck boost supply", "reject"),
        sample("make a 3 V to 12 V resistive voltage divider", "reject"),
        sample("replace R1 with a 22 uF capacitor", "reject"),
        sample("bridge rectifier or half-wave, you pick", "reject"),
        sample("turn up the car radio", "reject"),
    ]


def datasets():
    train, _, test = generate_circuits(raw=True)
    manual = probes()
    used = {normalize(x) for x, _, _ in manual}

    def take(data, graph, other, reject):
        count = Counter()
        selected = []
        for text, label, rows in data:
            target = graph if rows else reject if label == "reject" else other
            if count[label] >= target or normalize(text) in used:
                continue
            if label == 'replace':
                # The classifier corpus includes mismatched units for downstream validation.
                # Avoid training a generative planner to accept those examples.
                import re
                if not re.search(r'(?:R\d.*(?:Ω|ohms)|L\d.*mH|C\d.*[un]F)', text):
                    continue
            count[label] += 1
            used.add(normalize(text))
            selected.append((text, label, rows))
        assert set(count) == set(LABELS)
        return selected

    held = take(test, 10, 3, 15)
    examples = take(train, 128, 36, 128)
    for adjective, label in [('half', 'half'), ('full', 'bridge'), ('', 'rectifier')]:
        for root in ['rectification', 'rectifcation', 'rectifier', 'rectifiction', 'rectifer']:
            for prefix in ['build me a', 'draw the', 'i need a', 'please make a']:
                for suffix in ['', ' circuit', ' diagram']:
                    name = (adjective + ' ' + root).strip()
                    text = prefix + ' ' + name + suffix
                    if normalize(text) not in used:
                        used.add(normalize(text))
                        examples.append(sample(text, label))
    random.Random(8521).shuffle(examples)
    return dict(train=examples, synthetic=held, manual=manual)


def independent():
    """Additional checks held out from both training runs."""
    return [
        sample("could u make the four-diode bridge design for me", "bridge"),
        sample("build a rectifying bridge with a capacitor at its output", "bridge", CAP),
        sample("full wave rectificaton and scope pls", "bridge", SCOPE),
        sample("can we build a half-wave with filtering cap plus a scope?", "half", CAP, SCOPE),
        sample("hi can i get the 1 diode rectifier", "half"),
        sample("I only need the positive half of this sine. use one rectifier diode", "half"),
        sample("rectifier example please", "rectifier"),
        sample("12v supply, 4v desired, show a resistive divider", "ratio"),
        sample("I want 2.5V out from a 5V voltage divider", "ratio"),
        sample("draw two resistors as a potential divider", "divider"),
        sample("a 3V source driving a LED via 100 ohms", "led"),
        sample("can i see my led voltage with an oscilloscope? draw the circuit", "led", SCOPE),
        sample("sketch an RC for passing low frequencies", "low"),
        sample("build a filter to remove DC with a resistor and capacitor", "high"),
        sample("inductor then resistor as a low-pass", "rl-low"),
        sample("an RL network which keeps high frequencies and a scope", "rl-high", SCOPE),
        sample("put six resistances in series", "series"),
        sample("three parallel resistors please", "parallel"),
        sample("let me see a series rlc network with L of 15mH", "rlc"),
        sample("show how to make a transmitter using frequency modulation", "FM"),
        sample("amplitude modulation transmitting circuit", "AM"),
        sample("can you edit R3 so it is 820 ohms", "replace"),
        sample("can you measure the waveform with an oscilloscope across R1", "scope"),
        sample("could you put a 470uF cap over my load?", "smooth"),
        sample("please do not add that capacitor", "reject"),
        sample("a 4-diode half wave rectification stage", "reject"),
        sample("turn my led circuit into an inverter", "reject"),
        sample("replace the inductor L2 with 5 volts", "reject"),
        sample("choose a bridge or a divider", "reject"),
        sample("two diode full wave with transformer centre tap", "reject"),
        sample("rectifier but disconnect all ground connections", "reject"),
        sample("I want a 2-to-8 volt step-up using just a divider", "reject"),
        sample("make a motor controller", "reject"),
        sample("listen to university radio", "reject"),
        sample("invert a square wave with a NAND gate", "reject"),
        sample("set transmitter power to 45 watts", "reject"),
    ]


def expanded():
    data = datasets()
    data['independent'] = independent()
    rng = random.Random(715)
    used = {normalize(text) for part in data.values() for text, _, _ in part}
    extra = {
        'bridge': ['4 diode bridge', 'four-diode rectifying circuit', 'both halves with a diode bridge',
                   'four diodes to rectify ac', 'fullwave rectificaton', 'full rectifier', 'full-wave supply',
                   'bridge to convert ac to dc', 'diode bridge converter', 'full wave rectifcation'],
        'half': ['1 diode rectifier', 'diode rectifying positive half only', 'one diode supply',
                 'half wave rectifiction', 'halfwave rectifier', 'rectify just one half period'],
        'rectifier': ['rectfier', 'recitification', 'rectificaton', 'rectfication', 'rectify AC'],
        'led': ['red led plus resistor', 'led in series with 470 ohms', 'current limited led off 6v',
                'indicator led powered through a resistor', 'a battery and led with series resistance'],
        'ratio': ['drop 10V down to 6V with two resistors', 'voltage divider 15v input 2v output',
                  'get 2 V from 10 V with resistors', '3 volts out from a supply of 12 volts using a divider'],
        'divider': ['two resistors for voltage division', 'unloaded voltage divider', 'potential division circuit'],
        'rl-low': ['R and L lowpass filter', 'low pass with an inductor and resistance',
                   'coil resistor low pass', 'rl filter passing lows'],
        'rl-high': ['R and L highpass filter', 'high pass with an inductor and resistance',
                    'highpass with a coil and resistor', 'rl filter passing highs'],
        'low':['rc to cut high frequencies','RC passing the lows','pass low frequencies with R and C'],
        'high':['RC to block low frequencies','rc passing the highs','pass high frequencies with R and C'],
        'parallel':['four parallel resistances','resistors in parallel branches'],
        'series':['end to end resistors','three resistances one after another','5 resistances in series'],
        'reject':['a half wave rectifier based on 4 diodes', 'a half wave circuit using a diode bridge',
                  'center tap full wave rectification', 'two diode full wave centre tapped supply',
                  'step up from 1 volt to 9 volts with a divider','no ground on the bridge rectifier',
                  'a full-wave rectifier or an amplifier', 'either series or parallel resistors',
                  'a phone charger', 'the radio louder', 'a digital counter','the coverage map',
                  'switch the receiver to FM', 'an inverter circuit', 'a breadboard with no wires'],
    }
    for label, options in extra.items():
        for phrase in options:
            for lead in ['', 'i want ', 'hey make me ', 'can u design ', 'please show ', 'put together ',
                         'sketch me ', 'i would like ', 'wire ', 'i need ', 'how about ', 'let me see ']:
                for _ in range(3 if label in NETS or label=='reject' else 1):
                    command = lead+phrase
                    added = []
                    if label in ('half','bridge','ratio') and rng.random()<.4:
                        added.append(CAP)
                        command += rng.choice([' plus smoothing cap', ' with filtering capacitor',
                                               ' with a reservoir cap', ' and add a capacitor to smooth it'])
                    if label in NETS and rng.random()<.4:
                        command += rng.choice([' plus scope',' and measure it with an oscilloscope',' with a scope on output'])
                        added.append(SCOPE)
                    command += rng.choice(['', ' pls',' for class', ' for me?', ' circuit', ' diagram'])
                    if normalize(command) not in used:
                        used.add(normalize(command))
                        data['train'].append(sample(command,label,*added))
    for phrase in ['build a bridge','draw a half-wave rectifier','add a cap','replace C1','make an led circuit',
                   'increase the volume','change R1 to 47 nF','swap C1 for 15 ohms','set L1 to 10V','erase the bridge',
                   'add a scope and delete all parts','use two diodes for a center tapped full wave rectifier']:
        for lead in (['do not ', "don't ", 'please never ', 'never ', 'please do not '] if phrase.startswith(
                ('build','draw','add a cap','replace','make')) else ['', 'please ', 'can u ', 'kindly ', 'just ']):
            command = lead+phrase
            if normalize(command) not in used:
                data['train'].append(sample(command,'reject'))
                used.add(normalize(command))
    rng.shuffle(data['train'])
    return data
