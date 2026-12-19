/**
 * Short "what it is good for" chips, read from the provider's own model description
 * (Claude Code and Codex both describe each model in English). No chip is invented without a matching phrase.
 */
const RULES: [RegExp, string][] = [
  [/toughest|hardest|most capable|complex|professional/i, 'сложные задачи'],
  [/coding|code/i, 'код'],
  [/everyday/i, 'повседневка'],
  [/simpler|efficient/i, 'простые задачи'],
  [/fastest|fast|quick/i, 'быстро'],
  [/visual|image/i, 'картинки'],
  [/computer use/i, 'управление ПК'],
  [/intuitive|chat|conversation/i, 'общение']
]

export function purposeChips(description: string): string[] {
  const out: string[] = []
  for (const [re, label] of RULES) if (re.test(description) && !out.includes(label)) out.push(label)
  return out.slice(0, 4)
}
