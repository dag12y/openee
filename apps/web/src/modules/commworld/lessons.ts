import { reception, stations, type Reception } from './broadcast';
import { DEFAULT_PARAMS, DEFAULT_WORLD, type CommWorldSnapshot, type CommReceiverId } from './state';
import { evaluatePropagation } from './terrain';

export const challenges = [
  {
    title: 'Restore reception',
    goal: 'Tune Home to within 100 Hz of 10 kHz.',
    hint: 'Match the receiver dial to the studio carrier.',
  },
  {
    title: 'Cover the city',
    goal: 'Reach 12 dB SNR at 22 of 25 checkpoints with at most 35 W.',
    hint: 'Move the tower toward the center and raise it above rooftops.',
  },
  {
    title: 'Fix overmodulation',
    goal: 'Keep AM depth between 80% and 100% without envelope reversal.',
    hint: 'Open Modulation and set μ to 0.9.',
  },
  {
    title: 'Reach the ridge',
    goal: 'Get at least 12 dB SNR at Remote with up to 60 W.',
    hint: 'Move the tower east of the ridge or raise the mast.',
  },
  {
    title: 'Find interference',
    goal: 'Identify the strongest competing station at Home.',
    hint: 'Compare the four post-tuner powers in Stations. The largest dBm value wins.',
  },
];

export function startChallenge(s: CommWorldSnapshot, id: number): CommWorldSnapshot {
  const activeReceiverId: CommReceiverId = id === 3 ? 'remote' : 'residential';
  return {
    ...s,
    activeReceiverId,
    activeExperimentId: null,
    xrayMode: false,
    selectedEquipmentId: null,
    journeyActive: false,
    cameraMode: 'aerial',
    layers: { ...s.layers, coverageMap: id === 1 || id === 3 },
    world: { ...DEFAULT_WORLD, stations: id === 4 },
    params: {
      ...DEFAULT_PARAMS,
      audioSource: 'tone',
      txPowerW: id === 1 ? 3 : 40,
      mu: id === 2 ? 1.45 : 0.75,
      rxTuningFreqHz: id === 0 ? 12500 : 10000,
    },
  };
}

export function score(s: CommWorldSnapshot, id: number, answer: number) {
  const { params: p, world } = s;
  const tuned = Math.abs(p.rxTuningFreqHz - p.fcHz);
  const fixed = p.fcHz === 10000 && p.awgnEnabled && p.noiseLevel >= DEFAULT_PARAMS.noiseLevel;
  if (id === 0)
    return {
      pass: s.activeReceiverId === 'residential' && p.fcHz === 10000 && tuned <= 100,
      detail: 'Dial error ' + Math.abs(p.rxTuningFreqHz - 10000) + ' Hz',
    };
  if (id === 2)
    return { pass: p.scheme === 'AM' && p.mu >= 0.8 && p.mu <= 1, detail: p.scheme + ' · μ = ' + p.mu.toFixed(2) };
  if (id === 1) {
    let count = 0;
    for (let x = -30; x <= 30; x += 15)
      for (let z = -30; z <= 30; z += 15) {
        if (evaluatePropagation(x, z, 1.8, p, undefined, world).snrDb >= 12) count++;
      }
    return {
      pass: fixed && count >= 22 && p.txPowerW <= 35,
      detail: count + '/25 covered · ' + p.txPowerW + ' W',
    };
  }
  const { link, rivals } = reception(
    { ...s, activeReceiverId: id === 3 ? 'remote' : 'residential' },
    { x: 0, z: 0 },
  );
  if (id === 3)
    return {
      pass: fixed && link.snrDb >= 12 && p.txPowerW <= 60,
      detail: link.snrDb.toFixed(1) + ' dB · ' + p.txPowerW + ' W',
    };
  const powers = rivals.map((r) => r.rxPowerDbm);
  return {
    pass: powers.length > 0 && answer === powers.indexOf(Math.max(...powers)),
    detail: !powers.length ? 'Enable city stations.' : answer < 0 ? 'Choose a station.' : stations[answer]!.name,
  };
}

export function tutor(question: string, r: Reception, receiver: string) {
  const q = question
    .toLowerCase()
    .trim()
    .replace(/[?.!]$/, '');
  const { params: p, link, rivals, sinr } = r;
  if (/^(?:why|how|what|explain|which)\b/.test(q) && /\b(?:interference|interfering|station|sinr)\b/.test(q)) {
    if (!rivals.length) return 'Only the studio is broadcasting. Enable city stations to compare interference.';
    const powers = rivals.map((x) => x.rxPowerDbm);
    const strongest = Math.max(...powers);
    return (
      stations[powers.indexOf(strongest)]!.name +
      ' is the strongest competitor at ' +
      strongest.toFixed(1) +
      ' dBm. Studio SINR is ' +
      sinr.toFixed(1) +
      ' dB. Increase selectivity while tuned to the studio.'
    );
  }
  if (/^(?:why|how|what|explain)\b/.test(q) && /overmodulat|envelope/.test(q)) {
    return (
      'AM uses 1 + μm(t) for a normalized message. At μ = ' +
      p.mu.toFixed(2) +
      (p.mu > 1
        ? ' a full negative peak reverses the envelope. An envelope detector folds it upward. Reduce μ to 1 or less.'
        : ' the envelope stays nonnegative. Try “Show me overmodulation” to compare.')
    );
  }
  if (
    !/^(?:why|how|what|explain)\b/.test(q) ||
    !/\b(?:noisy|noise|weak|reception|signal|snr|radio|fading|detuning)\b/.test(q)
  )
    return;
  const losses = [
    [link.tuningLossDb, 'tuning', 'Tune to ' + p.fcHz + ' Hz.'],
    [link.terrainLossDb, 'terrain', 'Raise or move the tower.'],
    [link.buildingLossDb, 'buildings', 'Move the tower clear of the obstruction.'],
    [link.patternLossDb, 'antenna direction', 'Rotate the antenna toward the receiver.'],
  ] as const;
  const worst = losses.reduce((a, b) => (a[0] >= b[0] ? a : b));
  const reason =
    worst[0] > 0.5
      ? worst[1] + ' adds ' + worst[0].toFixed(1) + ' dB of loss. ' + worst[2]
      : 'path loss is ' + link.pathLossDb.toFixed(1) + ' dB. Compare higher transmit power or lower noise.';
  return (
    receiver +
    ' studio SNR is ' +
    link.snrDb.toFixed(1) +
    ' dB and ' +
    reason +
    (!p.awgnEnabled ? ' Injected noise is off. SNR uses the reference floor.' : '') +
    (rivals.length ? ' Including other stations, SINR is ' + sinr.toFixed(1) + ' dB.' : '')
  );
}
