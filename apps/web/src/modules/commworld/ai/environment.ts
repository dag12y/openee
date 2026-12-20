import { stations, tuneStation } from '../broadcast';
import type { CommWorldSnapshot, RadioWorld } from '../state';

// Complete, single-action phrases for controls outside the FLAN label set.
export function environmentCommand(before: CommWorldSnapshot, text: string) {
  const phrase = text
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]$/, '')
    .replace(/^(?:please|could you|can you|would you|pls|kindly) /, '')
    .replace(/ (?:please|for me|thanks)$/, '');
  const change = (patch: Partial<RadioWorld>, message: string) => ({
    next: { ...before, world: { ...before.world, ...patch } },
    message,
  });
  const station =
    /^(?:tune (?:in )?to|switch to|listen to|tune (?:the )?radio to) (\w+)(?: radio| station)?$/.exec(phrase);
  const selected = stations.find((s) => s.name.toLowerCase() === station?.[1]);
  if (selected)
    return {
      next: tuneStation(before, selected),
      message: `Tuned to ${selected.name} Radio at ${selected.hz / 1000} kHz on AM.`,
    };

  const toggle =
    /^(enable|disable|turn on|turn off) (?:the )?(city stations|other stations|directional antenna|barrier|echo|delayed echo|reflections|multipath)$/.exec(
      phrase,
    );
  if (toggle) {
    const on = toggle[1] === 'enable' || toggle[1] === 'turn on';
    const name = toggle[2]!;
    const field = name.endsWith('stations')
      ? 'stations'
      : name === 'directional antenna'
        ? 'directional'
        : name === 'barrier'
          ? 'barrier'
          : 'reflections';
    return change({ [field]: on }, `${on ? 'Enabled' : 'Disabled'} ${name}.`);
  }
  if (/^(?:add|place) (?:a |the )?barrier$/.test(phrase)) return change({ barrier: true }, 'Added a barrier.');
  if (/^remove (?:the )?barrier$/.test(phrase)) return change({ barrier: false }, 'Removed the barrier.');
  if (/^(?:stop|park|pause) (?:the )?car$/.test(phrase)) return change({ speed: 0 }, 'Stopped the car.');
  if (/^(?:start|resume) (?:the )?car$/.test(phrase)) return change({ speed: 1 }, 'Restored normal car speed.');
  const speed = /^(?:set|change) (?:the )?car speed to (\d*\.?\d+) ?[x×]$/.exec(phrase);
  if (speed) {
    const value = Number(speed[1]);
    if (value > 3 || !Number.isInteger(value * 4)) throw new Error('Use 0× to 3× in steps of 0.25×.');
    return change({ speed: value }, `Set car speed to ${value}×.`);
  }
  const bearing = /^(?:aim|point) (?:the )?antenna (?:at |to )?(\d+) ?(?:°|degrees?)$/.exec(phrase);
  if (bearing) {
    const value = Number(bearing[1]);
    if (value > 360 || value % 5) throw new Error('Use 0° to 360° in steps of 5°.');
    return change({ bearing: value, directional: true }, `Pointed the directional antenna at ${value}°.`);
  }
}

// Map informal wording to commands the existing model has learned. Preserve
// amounts, units and qualifiers so grounding can reject unsupported changes.
export function radioPhrase(clause: string) {
  return clause
    .replace(/^(?:please|can you|could you|would you|pls|kindly) /, '')
    .replace(/ (?:please|for me|thanks)$/, '')
    .replace(/^make (?:the )?(?:radio|sound|audio) (louder|quieter|softer)$/, (_, adjective) =>
      adjective === 'louder' ? 'increase volume' : 'decrease volume',
    )
    .replace(/^crank up (?:the )?(volume|power)(?= |$)/, 'increase $1')
    .replace(/^turn (?:the )?(noise|channel noise|volume|static) (up|down)(?= |$)/, 'turn $2 $1')
    .replace(/^(?:turn down|lower|reduce|decrease) (?:the )?static(?= |$)/, 'decrease channel noise')
    .replace(/^make (?:the )?signal (?:less noisy|cleaner)$/, 'decrease channel noise')
    .replace(/^give me (?:a )?bird['’]s eye view$/, 'show aerial view')
    .replace(/^tune (?:in )?to (\d*\.?\d+ ?(?:k?hz|kilohertz|hertz))$/, 'tune radio to $1')
    .replace(
      /^make (it|that) (?:(?:a little|a bit|slightly) )?(higher|lower)$/,
      (_, target, direction) => (direction === 'higher' ? 'increase ' : 'decrease ') + target,
    )
    .replace(/^(increase|decrease) (.+) (?:slightly|a bit|a little)$/, '$1 $2')
    .replace(/(\d) volts?$/, '$1 v');
}
