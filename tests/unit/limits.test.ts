import { describe, expect, it } from 'vitest'
import { claudeWindows, codexWindows } from '../../src/main/providers/limits'

describe('claudeWindows', () => {
  it('keeps only the windows the plan reports, in a stable order', () => {
    const rows = claudeWindows({
      seven_day: { utilization: 12, resets_at: '2026-12-24T10:00:00Z' },
      five_hour: { utilization: 41, utilization_precise: 41.5, resets_at: '2026-12-19T18:00:00Z' },
      seven_day_opus: null,
      seven_day_sonnet: { utilization: null, resets_at: null }
    })
    expect(rows).toEqual([
      { label: '5 часов', usedPercent: 41.5, resetsAt: Date.parse('2026-12-19T18:00:00Z') },
      { label: 'Неделя', usedPercent: 12, resetsAt: Date.parse('2026-12-24T10:00:00Z') }
    ])
  })
})

describe('codexWindows', () => {
  const snap = (primary: number, secondary: number) => ({
    limitId: 'codex',
    limitName: null,
    primary: { usedPercent: primary, windowDurationMins: 300, resetsAt: 1_800_000_000 },
    secondary: { usedPercent: secondary, windowDurationMins: 10080, resetsAt: null }
  })
  it('reads the single-bucket view and converts seconds to ms', () => {
    expect(codexWindows({ rateLimits: snap(30, 8), rateLimitsByLimitId: null })).toEqual([
      { label: '5 часов', usedPercent: 30, resetsAt: 1_800_000_000_000 },
      { label: 'Неделя', usedPercent: 8, resetsAt: null }
    ])
  })
  it('names extra buckets so they are not confused with the main one', () => {
    const extra = { ...snap(5, 1), limitId: 'other', limitName: 'GPT-Spark' }
    const rows = codexWindows({ rateLimits: snap(30, 8), rateLimitsByLimitId: { codex: snap(30, 8), other: extra } })
    expect(rows.map((r) => r.label)).toEqual(['5 часов', 'Неделя', 'GPT-Spark · 5 часов', 'GPT-Spark · Неделя'])
  })
})
