import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Cpu } from 'lucide-react'
import type { EffortLevel } from '@shared/agent'
import { useVesper } from '../state/store'

const EFFORT_LABEL: Record<EffortLevel, string> = {
  low: 'Быстро',
  medium: 'Средне',
  high: 'Глубоко',
  xhigh: 'Очень глубоко',
  max: 'Максимум'
}

// The owner's own pick for coding; only tags models the agent actually lists.
const CODING = new Set(['opus', 'fable'])

/** Model list comes from the real agent (its initialization), so only models this account can use appear. */
export function ModelPicker(): React.JSX.Element | null {
  const models = useVesper((s) => s.inspection?.data?.models)
  const model = useVesper((s) => s.model)
  const setModel = useVesper((s) => s.setModel)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])

  if (!models?.length) return null
  const current = models.find((m) => m.value === (model || 'default')) ?? models[0]!
  return (
    <div className="model-picker" ref={ref}>
      <button className={`chip ${open ? 'on' : ''}`} onClick={() => setOpen(!open)} title="Модель" data-testid="model-picker">
        <Cpu size={13} />
        <span>{current.displayName}</span>
        <ChevronDown size={13} className={`chev-down ${open ? 'open' : ''}`} />
      </button>
      {open && (
        <div className="model-menu" role="listbox">
          <div className="model-menu-title">Claude</div>
          {models.map((m, i) => (
            <button
              key={m.value}
              role="option"
              aria-selected={m.value === current.value}
              className={`model-item ${m.value === current.value ? 'active' : ''}`}
              style={{ animationDelay: `${i * 25}ms` }}
              onClick={() => {
                setModel(m.value === 'default' ? '' : m.value)
                setOpen(false)
              }}
              data-testid="model-item"
            >
              <span className="model-item-text">
                <span className="model-name">
                  {m.displayName}
                  {CODING.has(m.value) && <span className="model-tag">для кода</span>}
                </span>
                <span className="model-desc">{m.description}</span>
              </span>
              {m.value === current.value && <Check size={14} />}
            </button>
          ))}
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
  const models = useVesper((s) => s.inspection?.data?.models)
  const model = useVesper((s) => s.model)
  const effort = useVesper((s) => s.effort)
  const setEffort = useVesper((s) => s.setEffort)
  const running = useVesper((s) => s.runState === 'running')
  const trackRef = useRef<HTMLDivElement>(null)
  const [bubbles, setBubbles] = useState<Bubble[]>([])
  const seq = useRef(0)

  const info = models?.find((m) => m.value === (model || 'default')) ?? models?.[0]
  if (!info || info.efforts.length === 0) return null
  const stops: (EffortLevel | null)[] = [null, ...info.efforts]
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
        {effort ? EFFORT_LABEL[effort] : 'Авто'}
      </span>
      <div
        ref={trackRef}
        className={`effort-track lvl-${index} ${running ? 'live' : ''}`}
        role="slider"
        tabIndex={0}
        aria-valuemin={0}
        aria-valuemax={stops.length - 1}
        aria-valuenow={index}
        aria-valuetext={effort ? EFFORT_LABEL[effort] : 'Авто'}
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
