import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Cpu, Gem, HardDrive, LogIn, RefreshCw, RotateCcw, Sparkle, Zap } from 'lucide-react'
import type { EffortLevel, ModelOption, ProviderId } from '@shared/agent'
import { useVesper } from '../state/store'
import { OllamaPane } from './OllamaPane'
import { GeminiPane } from './GeminiPane'
import { purposeChips } from './model-notes'

const EFFORT_LABEL: Record<EffortLevel, string> = {
  minimal: 'Минимум',
  low: 'Быстро',
  medium: 'Средне',
  high: 'Глубоко',
  xhigh: 'Очень глубоко',
  max: 'Максимум',
  ultra: 'Ультра',
  persistent: 'Долгая работа'
}
const effortLabel = (e: string | null): string => (e ? (EFFORT_LABEL[e as EffortLevel] ?? e) : 'Авто')

// The owner's own pick for coding; only tags models the agent actually lists.
const CODING = new Set(['opus', 'fable'])

function useCurrentModel(): ModelOption | undefined {
  const provider = useVesper((s) => s.provider)
  const model = useVesper((s) => s.model)
  const claude = useVesper((s) => s.inspection?.data?.models)
  const codex = useVesper((s) => s.codex.info?.models)
  if (provider === 'gemini') return { value: model, displayName: model || 'Gemini', description: '', efforts: [] }
  if (provider === 'ollama') return model ? { value: model, displayName: model, description: '', efforts: [] } : undefined
  if (provider === 'codex') return codex?.find((m) => m.value === model) ?? codex?.find((m) => m.isDefault) ?? codex?.[0]
  return claude?.find((m) => m.value === (model || 'default')) ?? claude?.[0]
}

function ModelRow({ m, active, tag, onPick, delay }: { m: ModelOption; active: boolean; tag?: string; onPick(): void; delay: number }): React.JSX.Element {
  return (
    <button role="option" aria-selected={active} className={`model-item ${active ? 'active' : ''}`} style={{ animationDelay: `${delay}ms` }} onClick={onPick} data-testid="model-item">
      <span className="model-item-text">
        <span className="model-name">
          {m.displayName}
          {tag && <span className="model-tag">{tag}</span>}
        </span>
        <span className="model-desc">{m.description}</span>
        {purposeChips(m.description).length > 0 && (
          <span className="use-for">
            {purposeChips(m.description).map((c) => (
              <span key={c}>{c}</span>
            ))}
          </span>
        )}
      </span>
      {active && <Check size={14} />}
    </button>
  )
}

/** Models come from each agent itself (Claude Code initialization, Codex model/list), so only real ones appear. */
export function ModelPicker(): React.JSX.Element | null {
  const claude = useVesper((s) => s.inspection?.data)
  const codex = useVesper((s) => s.codex)
  const provider = useVesper((s) => s.provider)
  const model = useVesper((s) => s.model)
  const { setModel, loadCodex } = useVesper.getState()
  const current = useCurrentModel()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<ProviderId>(provider)
  const [loggingIn, setLoggingIn] = useState(false)
  const [loginError, setLoginError] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  // Codex is asked once, in the background, when the picker first appears.
  useEffect(() => {
    const c = useVesper.getState().codex
    if (!c.info && !c.loading && !c.error) void useVesper.getState().loadCodex()
  }, [])

  if (!claude?.models.length && !codex.info?.models.length) return null
  const pick = (value: string, p: ProviderId): void => {
    setModel(value, p)
    setOpen(false)
  }
  const login = async (): Promise<void> => {
    setLoggingIn(true)
    setLoginError(null)
    try {
      await window.vesper.agent.codexLogin()
      await loadCodex()
    } catch (e) {
      setLoginError(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    } finally {
      setLoggingIn(false)
    }
  }

  return (
    <div className="model-picker" ref={ref}>
      <button className={`chip ${open ? 'on' : ''}`} onClick={() => {
          setTab(provider)
          setOpen(!open)
        }} title="Модель" data-testid="model-picker">
        {provider === 'codex' ? <Sparkle size={13} /> : provider === 'gemini' ? <Gem size={13} /> : provider === 'ollama' ? <HardDrive size={13} /> : <Cpu size={13} />}
        <span>{current?.displayName ?? 'Модель'}</span>
        <ChevronDown size={13} className={`chev-down ${open ? 'open' : ''}`} />
      </button>
      {open && (
        <div className="model-menu" role="listbox">
          <div className="provider-tabs" role="tablist">
            {(
              [
                ['claude-code', 'Anthropic'],
                ['codex', 'OpenAI'],
                ['gemini', 'Gemini'],
                ['ollama', 'Локальные']
              ] as const
            ).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)} data-testid={`provider-tab-${id}`}>
                {label}
                {provider === id && <span className="dot" />}
              </button>
            ))}
            <span className="provider-glider" style={{ transform: `translateX(${(['claude-code', 'codex', 'gemini', 'ollama'] as const).indexOf(tab as 'codex') * 100}%)` }} />
          </div>

          <div className="provider-pane" key={tab}>
            {tab === 'gemini' ? (
              <GeminiPane active={provider === 'gemini' ? model : null} onPick={(m) => pick(m, 'gemini')} />
            ) : tab === 'ollama' ? (
              <OllamaPane active={provider === 'ollama' ? model : null} onPick={(name) => pick(name, 'ollama')} />
            ) : tab === 'claude-code' ? (
              <>
                <div className="model-menu-title">
                  <span>Claude</span>
                  {claude?.account && <span className="plan-pill" title={claude.account}>{claude.account}</span>}
                </div>
                {!claude && <div className="model-note">Открой проект, чтобы увидеть модели Claude.</div>}
                {(claude?.models ?? []).map((m, i) => (
                  <ModelRow
                    key={`c-${m.value}`}
                    m={m}
                    active={provider === 'claude-code' && m.value === (model || 'default')}
                    tag={CODING.has(m.value) ? 'для кода' : undefined}
                    delay={i * 25}
                    onPick={() => pick(m.value === 'default' ? '' : m.value, 'claude-code')}
                  />
                ))}
              </>
            ) : (
              <>
                <div className="model-menu-title">
                  <span>ChatGPT · Codex</span>
                  {codex.info?.account ? <span className="plan-pill" title={codex.info.account}>{codex.info.account}</span> : codex.loading ? <RefreshCw size={11} className="spin" /> : null}
                </div>
                {codex.error && <div className="model-note bad-text">{codex.error}</div>}
                {codex.info && !codex.info.account && (
                  <div className="model-note">
                    Нет входа в ChatGPT.
                    <button className="btn btn-primary btn-sm" disabled={loggingIn} onClick={() => void login()} data-testid="codex-login">
                      {loggingIn ? <RefreshCw size={12} className="spin" /> : <LogIn size={12} />} {loggingIn ? 'Жду браузер…' : 'Войти в ChatGPT'}
                    </button>
                    {loginError && <span className="bad-text">{loginError}</span>}
                  </div>
                )}
                {(codex.info?.models ?? []).map((m, i) => (
                  <ModelRow key={`x-${m.value}`} m={m} active={provider === 'codex' && current?.value === m.value} delay={i * 25} onPick={() => pick(m.value, 'codex')} />
                ))}
                {codex.info && <div className="model-note muted">Codex работает в песочнице: меняет файлы только в папке проекта и не спрашивает разрешений. Другой провайдер начинает новый чат.</div>}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// How the ambient effect grows with each step: 0 = calm "Авто", 4 = the top level.
interface Heat {
  every: number // ms between spawns
  count: number // particles per spawn
  rise: [number, number] // px, min..max
  life: [number, number] // ms
  size: [number, number] // px
  sparks: number // share of particles drawn as hot sparks
}
const HEAT: Heat[] = [
  { every: 1400, count: 1, rise: [14, 22], life: [1800, 2400], size: [2, 4], sparks: 0 },
  { every: 700, count: 1, rise: [18, 30], life: [1400, 2000], size: [3, 5], sparks: 0 },
  { every: 380, count: 2, rise: [24, 40], life: [1100, 1600], size: [3, 6], sparks: 0.15 },
  { every: 200, count: 2, rise: [30, 52], life: [900, 1300], size: [3, 7], sparks: 0.4 },
  { every: 90, count: 3, rise: [38, 70], life: [700, 1100], size: [3, 8], sparks: 0.7 }
]
const rand = (a: number, b: number): number => a + Math.random() * (b - a)

function heatOf(index: number, last: number): number {
  return last <= 0 ? 0 : Math.round((index / last) * (HEAT.length - 1))
}

/** Spawns particles straight into the DOM, so the slider never re-renders for them. */
function spawn(layer: HTMLElement, heat: number, fillPct: number, burst = false): void {
  const h = HEAT[heat] ?? HEAT[0]!
  const n = burst ? 10 + heat * 4 : h.count
  for (let i = 0; i < n && layer.childElementCount < 160; i++) {
    const p = document.createElement('span')
    const spark = Math.random() < (burst ? Math.max(0.3, h.sparks) : h.sparks)
    p.className = spark ? 'fx spark' : 'fx bubble-amb'
    const size = rand(h.size[0], h.size[1]) * (spark ? 0.7 : 1)
    // Ambient particles rise from anywhere along the filled part; a burst comes from the thumb.
    const x = burst ? fillPct : rand(0, Math.max(fillPct, 6))
    p.style.left = `${x}%`
    p.style.width = p.style.height = `${size}px`
    p.style.setProperty('--dx', `${rand(-1, 1) * (burst ? 34 : 10)}px`)
    p.style.setProperty('--dy', `${-rand(h.rise[0], h.rise[1]) * (burst ? 1.2 : 1)}px`)
    p.style.setProperty('--hue', `${spark ? rand(10, 50) : rand(180, 320)}`)
    p.style.animationDuration = `${rand(h.life[0], h.life[1])}ms`
    p.addEventListener('animationend', () => p.remove(), { once: true })
    layer.appendChild(p)
  }
}

export function EffortSlider(): React.JSX.Element | null {
  const info = useCurrentModel()
  const effort = useVesper((s) => s.effort)
  const setEffort = useVesper((s) => s.setEffort)
  const running = useVesper((s) => s.runState === 'running')
  const trackRef = useRef<HTMLDivElement>(null)
  const fxRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [pressed, setPressed] = useState(false)

  const stops: (EffortLevel | null)[] = info ? [null, ...(info.efforts as EffortLevel[])] : [null]
  const last = stops.length - 1
  const index = Math.max(0, stops.indexOf(effort))
  const pct = last > 0 ? (index / last) * 100 : 0
  const base = heatOf(index, last)
  // A running turn adds one step of heat, so the slider "works" while the model thinks.
  const heat = Math.min(HEAT.length - 1, base + (running ? 1 : 0))
  const visible = !!info && info.efforts.length > 0

  // Constant ambient emitter while the big panel is open; its rate and look follow the heat.
  useEffect(() => {
    const layer = fxRef.current
    if (!open || !visible || !layer || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = window.setInterval(() => {
      if (!document.hidden) spawn(layer, heat, pct)
    }, (HEAT[heat] ?? HEAT[0]!).every)
    return () => window.clearInterval(id)
  }, [open, visible, heat, pct])

  // Click outside or Esc closes the panel.
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent): void => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', away)
    window.addEventListener('keydown', esc)
    trackRef.current?.focus()
    return () => {
      window.removeEventListener('mousedown', away)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  if (!visible) return null

  const pick = (i: number): void => {
    const ni = Math.min(Math.max(i, 0), last)
    const next = stops[ni] ?? null
    if (next === effort) return
    setEffort(next)
    const layer = fxRef.current
    if (layer && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      spawn(layer, heatOf(ni, last), (ni / last) * 100, true)
    }
  }

  const fromPointer = (clientX: number): void => {
    const r = trackRef.current?.getBoundingClientRect()
    if (!r) return
    pick(Math.round(((clientX - r.left) / r.width) * last))
  }

  return (
    <div className={`effort-wrap heat-${heat}`} ref={boxRef}>
      <button
        className={`chip effort-chip ${open ? 'on' : ''}`}
        onClick={() => setOpen((o) => !o)}
        title="Сила мышления: чем выше, тем дольше и глубже думает модель"
        data-testid="effort-chip"
      >
        <span className="effort-mini">
          <span style={{ width: `${Math.max(pct, 8)}%` }} />
        </span>
        <span className="effort-chip-label" key={String(effort)}>
          {effortLabel(effort)}
        </span>
      </button>
      {open && (
        <div className={`effort-pop heat-${heat} ${pressed ? 'pressed' : ''}`} data-testid="effort-pop">
          <div className="effort-flash" aria-hidden />
          <div className="effort-head">
            <Zap size={15} className="effort-zap" />
            <div className="effort-title">
              <b key={String(effort)}>{effortLabel(effort)}</b>
              <span>{info.displayName}</span>
            </div>
            <button className="icon-btn" title="Вернуть «Авто»" onClick={() => pick(0)} disabled={index === 0}>
              <RotateCcw size={14} />
            </button>
          </div>
          {base === HEAT.length - 1 && <div className="effort-ultra">ультра-режим</div>}
          <div
            ref={trackRef}
            className={`effort-track lvl-${index} ${running ? 'live' : ''}`}
            role="slider"
            tabIndex={0}
            aria-valuemin={0}
            aria-valuemax={last}
            aria-valuenow={index}
            aria-valuetext={effortLabel(effort)}
            data-testid="effort-slider"
            data-heat={heat}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              setPressed(true)
              fromPointer(e.clientX)
            }}
            onPointerMove={(e) => {
              if (e.buttons === 1) fromPointer(e.clientX)
            }}
            onPointerUp={() => setPressed(false)}
            onPointerCancel={() => setPressed(false)}
            onLostPointerCapture={() => setPressed(false)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowUp') pick(index + 1)
              else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') pick(index - 1)
              else if (e.key === 'Home') pick(0)
              else if (e.key === 'End') pick(last)
              else return
              e.preventDefault()
            }}
          >
            <div className="effort-rail">
              <div className="effort-fill" style={{ width: `calc(${pct / 100} * (100% - 32px) + 32px)` }} />
            </div>
            {stops.map((s, i) => (
              <span key={String(s)} className={`effort-stop ${i <= index ? 'on' : ''}`} style={{ left: `calc(${i / last} * (100% - 32px) + 16px)` }} />
            ))}
            <div className="effort-fx" ref={fxRef} aria-hidden />
            <div className="effort-thumb" style={{ left: `calc(${pct / 100} * (100% - 32px) + 16px)` }}>
              <span className="effort-ring" />
              <span className="effort-ring r2" />
            </div>
          </div>
          <div className="effort-scale">
            {stops.map((s, i) => (
              <button key={String(s)} className={i === index ? 'on' : ''} onClick={() => pick(i)}>
                {effortLabel(s)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
