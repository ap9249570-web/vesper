import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Cpu, HardDrive, LogIn, RefreshCw, Sparkle } from 'lucide-react'
import type { EffortLevel, ModelOption, ProviderId } from '@shared/agent'
import { useVesper } from '../state/store'
import { OllamaPane } from './OllamaPane'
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
        {provider === 'codex' ? <Sparkle size={13} /> : provider === 'ollama' ? <HardDrive size={13} /> : <Cpu size={13} />}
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
                ['ollama', 'Локальные']
              ] as const
            ).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)} data-testid={`provider-tab-${id}`}>
                {label}
                {provider === id && <span className="dot" />}
              </button>
            ))}
            <span className="provider-glider" style={{ transform: `translateX(${(['claude-code', 'codex', 'ollama'] as const).indexOf(tab as 'codex') * 100}%)` }} />
          </div>

          <div className="provider-pane" key={tab}>
            {tab === 'ollama' ? (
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

interface Bubble {
  id: number
  x: number
  size: number
  delay: number
}

/** Reasoning effort, with the levels the selected model really supports. "Авто" leaves it to the agent. */
export function EffortSlider(): React.JSX.Element | null {
  const info = useCurrentModel()
  const effort = useVesper((s) => s.effort)
  const setEffort = useVesper((s) => s.setEffort)
  const running = useVesper((s) => s.runState === 'running')
  const trackRef = useRef<HTMLDivElement>(null)
  const [bubbles, setBubbles] = useState<Bubble[]>([])
  const seq = useRef(0)

  if (!info || info.efforts.length === 0) return null
  const stops: (EffortLevel | null)[] = [null, ...(info.efforts as EffortLevel[])]
  const index = Math.max(0, stops.indexOf(effort))
  const pct = (index / (stops.length - 1)) * 100

  const pick = (i: number): void => {
    const next = stops[Math.min(Math.max(i, 0), stops.length - 1)] ?? null
    if (next === effort) return
    setEffort(next)
    // A little burst of bubbles from the thumb.
    const burst: Bubble[] = Array.from({ length: 7 }, () => ({
      id: seq.current++,
      x: (Math.random() - 0.5) * 26,
      size: 3 + Math.random() * 5,
      delay: Math.random() * 120
    }))
    setBubbles((b) => [...b, ...burst])
    setTimeout(() => setBubbles((b) => b.filter((x) => !burst.includes(x))), 1100)
  }

  const fromPointer = (clientX: number): void => {
    const r = trackRef.current?.getBoundingClientRect()
    if (!r) return
    pick(Math.round(((clientX - r.left) / r.width) * (stops.length - 1)))
  }

  return (
    <div className="effort" title="Сила мышления: чем выше, тем дольше и глубже думает модель">
      <span className="effort-label" key={String(effort)}>
        {effortLabel(effort)}
      </span>
      <div
        ref={trackRef}
        className={`effort-track lvl-${index} ${running ? 'live' : ''}`}
        role="slider"
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={stops.length - 1}
        aria-valuenow={index}
        aria-valuetext={effortLabel(effort)}
        data-testid="effort-slider"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          fromPointer(e.clientX)
        }}
        onPointerMove={(e) => {
          if (e.buttons === 1) fromPointer(e.clientX)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') pick(index + 1)
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') pick(index - 1)
          else return
          e.preventDefault()
        }}
      >
        <div className="effort-fill" style={{ width: `${pct}%` }} />
        {stops.map((s, i) => (
          <span key={String(s)} className={`effort-stop ${i <= index ? 'on' : ''}`} style={{ left: `${(i / (stops.length - 1)) * 100}%` }} />
        ))}
        <div className="effort-thumb" style={{ left: `${pct}%` }}>
          {bubbles.map((b) => (
            <span key={b.id} className="bubble" style={{ ['--bx' as string]: `${b.x}px`, width: b.size, height: b.size, animationDelay: `${b.delay}ms` }} />
          ))}
        </div>
      </div>
    </div>
  )
}
