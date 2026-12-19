/** Pure mapping of each provider's own usage answer into display rows. No numbers are invented here. */
import type { UsageWindow } from '@shared/agent'

export type ClaudeWindow = { utilization: number | null; utilization_precise?: number | null; resets_at: string | null } | null | undefined
export interface ClaudeUsage {
  rate_limits_available: boolean
  rate_limits: Record<string, ClaudeWindow> | null
}
const CLAUDE_WINDOWS: [string, string][] = [
  ['five_hour', '5 часов'],
  ['seven_day', 'Неделя'],
  ['seven_day_opus', 'Неделя · Opus'],
  ['seven_day_sonnet', 'Неделя · Sonnet']
]

/** Turns the SDK's windows into display rows; windows the plan does not have are skipped. */
export function claudeWindows(limits: Record<string, ClaudeWindow>): UsageWindow[] {
  const rows: UsageWindow[] = []
  for (const [key, label] of CLAUDE_WINDOWS) {
    const w = limits[key]
    if (!w || (w.utilization == null && !w.resets_at)) continue
    const resets = w.resets_at ? Date.parse(w.resets_at) : NaN
    rows.push({ label, usedPercent: w.utilization_precise ?? w.utilization, resetsAt: Number.isFinite(resets) ? resets : null })
  }
  return rows
}

type CodexWindow = { usedPercent: number; windowDurationMins: number | null; resetsAt: number | null } | null
type CodexSnapshot = { limitId: string | null; limitName: string | null; primary: CodexWindow; secondary: CodexWindow }
export interface CodexRateLimits {
  rateLimits: CodexSnapshot | null
  rateLimitsByLimitId: Record<string, CodexSnapshot | undefined> | null
}

function windowLabel(mins: number | null): string {
  if (mins == null) return 'Окно'
  if (mins === 300) return '5 часов'
  if (mins === 10080) return 'Неделя'
  if (mins % 1440 === 0) return `${mins / 1440} дн.`
  if (mins % 60 === 0) return `${mins / 60} ч`
  return `${mins} мин`
}

/** Display rows from Codex's own `account/rateLimits/read` answer. */
export function codexWindows(r: CodexRateLimits): UsageWindow[] {
  const snaps = Object.values(r.rateLimitsByLimitId ?? {}).filter((x): x is CodexSnapshot => !!x)
  const list = snaps.length ? snaps : r.rateLimits ? [r.rateLimits] : []
  const rows: UsageWindow[] = []
  for (const s of list) {
    // Name extra buckets (for example a per-model quota) so they are not mistaken for the main one.
    const prefix = list.length > 1 && s.limitName && s.limitId !== 'codex' ? `${s.limitName} · ` : ''
    for (const w of [s.primary, s.secondary]) {
      if (!w) continue
      rows.push({ label: prefix + windowLabel(w.windowDurationMins), usedPercent: w.usedPercent, resetsAt: w.resetsAt == null ? null : w.resetsAt * 1000 })
    }
  }
  return rows
}
