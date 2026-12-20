import type { Edit } from './circuit-plan';

export type Goal = { mode: 'inspect' | 'suggest' | 'improve'; volts?: number; ripple?: boolean; linear?: boolean };
export type Finding = { report: string; edit?: Edit; change?: string };

export function circuitGoal(command: string): Goal | undefined {
  const text = command.toLowerCase().trim().replace(/[.!?]+$/, '').replace(/[,;]+/g, ' ')
    .replace(/\s+/g, ' ').replace(/^(?:(?:please|can you|could you|now|then|just) )+/, '')
    .replace(/ (?:please|for me)$/, '');
  if (/^(?:(?:check|inspect|analyse|analyze|explain|diagnose|measure) (?:it|this|(?:my |the |this )?(?:circuit|output|ripple|rectifier|divider))|(?:what is|what's|explain what is) wrong(?: with (?:it|this|the circuit))?|why is (?:it|(?:my |the )?output) (?:noisy|unstable|not smooth)|how much ripple(?: is there)?)$/.test(text))
    return { mode: 'inspect' };
  if (/^(?:make it linear(?: (?:and )?make it better)?|linearize it)$/.test(text))
    return { mode: 'suggest', linear: true };
  if (/^(?:suggest (?:an improvement|improvements|a fix)|how (?:can|do) i improve (?:it|this|the circuit)|what (?:can|should) i change)$/.test(text))
    return { mode: 'suggest' };
  if (/^(?:make (?:it|this|(?:the |my |this )?(?:circuit|output|rectifier)) better|(?:improve|optimize|optimise|fix) (?:it|this|(?:the |my |this )?(?:circuit|output|rectifier)))$/.test(text))
    return { mode: 'improve' };
  if (/^(?:(?:reduce|minimize|lower|decrease|remove) (?:the )?(?:output |voltage )?ripple|smooth (?:out )?(?:it|the output)|make (?:it|(?:my |the )?output) (?:even )?(?:smooth|smoother|closer to dc|more stable|less noisy))$/.test(text))
    return { mode: 'improve', ripple: true };
  const voltage = /^(?:set|adjust|make|bring) (?:the )?(?:divider )?output(?: voltage)? (?:to |closer to )?(\d*\.?\d+) ?(?:v|volts?)$/.exec(text);
  if (voltage) return { mode: 'improve', volts: Number(voltage[1]) };
}
