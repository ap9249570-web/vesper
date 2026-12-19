import { useEffect, useRef, useState } from 'react'
import { Gauge, RefreshCw } from 'lucide-react'
import type { UsageWindow } from '@shared/agent'
import { useVesper, type LimitProvider } from '../state/store'

const SOURCE: Record<LimitProvider, string> = { 'claude-code': 'Claude', codex: 'ChatGPT' }

function tone(p: number | null): string {
  if (p == null) return 'muted'
  return p >= 85 ? 'hot' : p >= 60 ? 'warm' : 'ok'
}

function resetText(at: number | null, now: number): string {
  if (at == null) return 'время сброса не сообщено'
  const ms = at - now
  if (ms <= 0) return 'уже сброшен'
  const mins = Math.round(ms / 60_000)
  if (mins < 60) return `сброс через ${mins} мин`
  const h = Math.floor(mins / 60)
  if (h < 24) return `сброс через ${h} ч ${mins % 60} мин`
  return `сброс ${new Date(at).toLocaleString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
}

function pct(p: number | null): string {
  return p == null ? '—' : `${Math.round(p)}%`
}

/** Subscription limits of the active provider, only as the provider itself reports them. */
export function UsageChip(): React.JSX.Element | null {
  const provider = useVesper((s) => s.provider)
  const projectPath = useVesper((s) => s.project?.path)
  const runState = useVesper((s) => s.runState)
  const loadLimits = useVesper((s) => s.loadLimits)
  const key: LimitProvider | null = provider === 'claude-code' || provider === 'codex' ? provider : null
  const entry = useVesper((s) => (key ? s.limits[key] : undefined))
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const box = useRef<HTMLDivElement>(null)
  const wasRunning = useRef(false)

  useEffect(() => {
    if (key) void loadLimits(key)
  }, [key, projectPath, loadLimits])

  // A finished turn spent some of the limit: read the fresh numbers.
  useEffect(() => {
    if (runState === 'running') wasRunning.current = true
    else if (wasRunning.current && key) {
      wasRunning.current = false
      void loadLimits(key, true)
    }
  }, [runState, key, loadLimits])

  useEffect(() => {
    if (!open) return
    const tick = window.setInterval(() => setNow(Date.now()), 30_000)
    const away = (e: MouseEvent): void => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', away)
    return () => {
      window.clearInterval(tick)
      window.removeEventListener('mousedown', away)
    }
  }, [open])

  const data = entry?.data
  // Nothing to show for API-key sign-in or when the provider gave no windows.
  if (!key || !data || !data.available || data.windows.length === 0) return null

  const top = data.windows.reduce<UsageWindow | null>((m, w) => (w.usedPercent != null && (m?.usedPercent == null || w.usedPercent > m.usedPercent) ? w : m), null)
  const ring = Math.min(100, Math.max(0, top?.usedPercent ?? 0))

  return (
    <div className="usage" ref={box}>
      <button
        className={`chip usage-chip ${tone(top?.usedPercent ?? null)} ${open ? 'on' : ''}`}
        onClick={() => {
          setNow(Date.now())
          setOpen((o) => !o)
        }}
        title={`Лимиты подписки ${SOURCE[key]}`}
        data-testid="usage-chip"
      >
        <span className="usage-ring" style={{ ['--p' as string]: `${ring}` }} />
        <span>{pct(top?.usedPercent ?? null)}</span>
      </button>
      {open && (
        <div className="usage-menu" data-testid="usage-menu">
          <div className="model-menu-title">
            <span>
              <Gauge size={12} /> Лимиты {SOURCE[key]}
            </span>
            <button className="icon-btn" onClick={() => void loadLimits(key, true)} title="Обновить" disabled={entry?.loading}>
              <RefreshCw size={12} className={entry?.loading ? 'spin' : ''} />
            </button>
          </div>
          {data.windows.map((w, i) => (
            <div key={w.label} className="usage-row" style={{ animationDelay: `${i * 40}ms` }}>
              <div className="usage-row-head">
                <span>{w.label}</span>
                <b className={tone(w.usedPercent)}>{pct(w.usedPercent)}</b>
              </div>
              <div className="usage-bar">
                <span className={tone(w.usedPercent)} style={{ width: `${Math.min(100, w.usedPercent ?? 0)}%` }} />
              </div>
              <div className="usage-reset">{resetText(w.resetsAt, now)}</div>
            </div>
          ))}
          <div className="usage-foot">
            Данные от {SOURCE[key]}, обновлено {new Date(data.fetchedAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
            {entry?.error ? ` · ошибка обновления: ${entry.error}` : ''}
          </div>
        </div>
      )}
    </div>
  )
}
