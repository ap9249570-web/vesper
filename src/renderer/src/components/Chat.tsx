import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Square } from 'lucide-react'
import type { ProviderId } from '@shared/agent'
import { useVesper } from '../state/store'
import { summarizeTool, type TimelineItem } from '../state/timeline'
import { VesperMark } from './VesperMark'
import { Markdown } from './Markdown'
import { UsageChip } from './UsageChip'
import { VoiceButton } from './VoiceButton'
import { EffortSlider, ModelPicker } from './ModelControls'

export function Chat(): React.JSX.Element {
  const { project, items, runState, error, sessionKey } = useVesper()
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [items])

  if (!project) {
    return (
      <div className="hero">
        <VesperMark className="hero-mark" />
        <h1>Добро пожаловать в Vesper</h1>
        <p className="muted">Открой папку с кодом: агент будет работать только в ней.</p>
        <button className="btn btn-primary" onClick={() => void useVesper.getState().openFolder()}>
          Открыть папку…
        </button>
      </div>
    )
  }

  return (
    <div className="chat">
      <div className="timeline" data-testid="timeline">
        {items.length === 0 && <Welcome project={project.name} resumed={Boolean(sessionKey)} />}
        {items.map((it) => (
          <Item key={it.key} item={it} />
        ))}
        {runState === 'running' && <div className="working" aria-live="polite">Claude работает…</div>}
        {error && <div className="error-banner">{error}</div>}
        <div ref={endRef} />
      </div>
      <Composer />
    </div>
  )
}

const SUGGESTIONS = [
  'Объясни структуру этого проекта',
  'Найди и почини падающие тесты',
  'Сделай ревью незакоммиченных изменений',
  'Напиши README для проекта'
]

const AGENT_NAME: Record<ProviderId, string> = { 'claude-code': 'Claude', codex: 'ChatGPT', gemini: 'Gemini', ollama: 'Локальная модель' }
const AGENT_FOR: Record<ProviderId, string> = { 'claude-code': 'Claude', codex: 'ChatGPT', gemini: 'Gemini', ollama: 'локальной модели' }

const RESULT_REASON: Record<string, string> = {
  error_during_execution: 'сбой во время работы',
  error_max_turns: 'достигнут предел ходов',
  error_max_budget_usd: 'достигнут предел бюджета'
}

function Welcome({ project, resumed }: { project: string; resumed: boolean }): React.JSX.Element {
  const setDraft = useVesper((s) => s.setDraft)
  const agent = AGENT_NAME[useVesper((s) => s.provider)]
  return (
    <div className="welcome">
      <VesperMark className="hero-mark small" />
      <h1>Чем займёмся в {project}?</h1>
      <p className="muted">{resumed ? 'Сессия готова, продолжай.' : `Опиши задачу. ${agent} прочитает код, выполнит команды и покажет каждое действие.`}</p>
      <div className="suggestions">
        {SUGGESTIONS.map((t, i) => (
          <button key={t} className="suggestion" style={{ animationDelay: `${80 + i * 40}ms` }} onClick={() => setDraft(t)}>
            {t}
          </button>
        ))}
      </div>
    </div>
  )
}

function Item({ item }: { item: TimelineItem }): React.JSX.Element {
  // A local model costs nothing; the agent's dollar figure is priced as if it were Claude.
  const local = useVesper((s) => s.provider === 'ollama')
  switch (item.kind) {
    case 'user':
      return <div className="msg msg-user">{item.text}</div>
    case 'text':
      return (
        <div className="msg msg-agent">
          <span className="agent-dot" aria-hidden />
          <div className="msg-agent-text">
            <Markdown text={item.text} />
          </div>
        </div>
      )
    case 'tool':
      return <ToolCard item={item} />
    case 'permission':
      return <PermissionCard item={item} />
    case 'result':
      return (
        <div className={`result ${item.ok ? '' : 'result-bad'}`} data-testid="result">
          {item.ok ? 'Готово' : item.subtype === 'success' ? 'Завершено с ошибкой' : `Завершено с ошибкой (${RESULT_REASON[item.subtype] ?? item.subtype})`} · {(item.durationMs / 1000).toFixed(1)} с · ходов:{' '}
          {item.turns}
          {item.costUsd !== null && !local ? ` · $${item.costUsd.toFixed(4)}` : ''}
          {item.errors.length > 0 && <div className="mono small">{item.errors.join('\n')}</div>}
        </div>
      )
    case 'error':
      return <div className="error-banner">{item.message}</div>
  }
}

function ToolCard({ item }: { item: Extract<TimelineItem, { kind: 'tool' }> }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const summary = summarizeTool(item.name, item.input)
  const state = item.result === null ? 'running' : item.result.isError ? 'error' : 'done'
  return (
    <div className={`tool tool-${state} ${item.subagent ? 'tool-sub' : ''}`}>
      <button className="tool-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="tool-name">{item.name}</span>
        <span className="tool-summary mono">{summary}</span>
        <span className="tool-state">{state === 'running' ? '…' : state === 'error' ? 'ошибка' : '✓'}</span>
      </button>
      {open && (
        <div className="tool-body">
          <div className="tool-label">Вход</div>
          <pre className="mono">{JSON.stringify(item.input, null, 2)}</pre>
          {item.result && (
            <>
              <div className="tool-label">Результат</div>
              <pre className="mono">{item.result.content || '(пусто)'}</pre>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function PermissionCard({ item }: { item: Extract<TimelineItem, { kind: 'permission' }> }): React.JSX.Element {
  const respond = useVesper((s) => s.respond)
  const summary = summarizeTool(item.toolName, item.input)
  const decided =
    item.decision === null ? null : item.decision === 'deny' ? 'Отклонено' : item.decision === 'allow_always' ? 'Разрешено всегда' : 'Разрешено'
  return (
    <div className={`permission ${decided ? 'permission-done' : ''}`} data-testid="permission">
      <div className="permission-title">{item.title ?? `Разрешить ${item.toolName}?`}</div>
      {summary && <pre className="mono permission-cmd">{summary}</pre>}
      {item.description && <div className="muted small">{item.description}</div>}
      {item.reason && <div className="muted small">Причина: {item.reason}</div>}
      {decided ? (
        <div className="muted small">{decided}</div>
      ) : (
        <div className="permission-actions">
          <button className="btn" onClick={() => void respond(item.key, 'allow')}>
            Разрешить
          </button>
          {item.canAlwaysAllow && (
            <button className="btn btn-ghost" onClick={() => void respond(item.key, 'allow_always')}>
              Разрешать всегда
            </button>
          )}
          <button className="btn btn-danger" onClick={() => void respond(item.key, 'deny')}>
            Отклонить
          </button>
        </div>
      )}
    </div>
  )
}

function Composer(): React.JSX.Element {
  const provider = useVesper((s) => s.provider)
  const text = useVesper((s) => s.draft)
  const setText = useVesper((s) => s.setDraft)
  const runState = useVesper((s) => s.runState)
  const { send, stop } = useVesper.getState()
  const running = runState === 'running'
  const ref = useRef<HTMLTextAreaElement>(null)
  const project = useVesper((s) => s.project)

  // The model list comes from the agent's own initialization (no model call).
  useEffect(() => {
    if (project) void useVesper.getState().inspect()
  }, [project])

  useEffect(() => {
    ref.current?.focus()
    // Grow with content up to a limit.
    const el = ref.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = `${Math.min(el.scrollHeight, 240)}px`
    }
  }, [text])

  const submit = (): void => {
    const t = text.trim()
    if (!t || running) return
    setText('')
    void send(t)
  }

  return (
    <div className="composer">
      <div className={`composer-box ${running ? 'running' : ''}`}>
      <textarea
        ref={ref}
        value={text}
        placeholder={`Опиши задачу для ${AGENT_FOR[provider]}…`}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            submit()
          } else if (e.key === 'Escape' && running) {
            void stop()
          }
        }}
        rows={1}
        data-testid="composer"
      />
      <div className="composer-bar">
        <ModelPicker />
        <EffortSlider />
        <span className="composer-spacer" />
        <UsageChip />
        <VoiceButton disabled={running} />
      {running ? (
        <button className="send-btn stop" onClick={() => void stop()} data-testid="stop" title="Остановить (Esc)">
          <Square size={14} fill="currentColor" />
        </button>
      ) : (
        <button className="send-btn" onClick={submit} disabled={!text.trim()} data-testid="send" title="Отправить (Enter)">
          <ArrowUp size={18} />
        </button>
      )}
      </div>
      </div>
      <div className="composer-hint">Enter — отправить · Shift+Enter — новая строка · Esc — остановить</div>
    </div>
  )
}
