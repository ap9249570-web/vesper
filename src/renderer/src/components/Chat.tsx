import { useEffect, useRef, useState } from 'react'
import { useVesper } from '../state/store'
import { summarizeTool, type TimelineItem } from '../state/timeline'

export function Chat(): React.JSX.Element {
  const { project, items, runState, error, sessionKey } = useVesper()
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [items])

  if (!project) {
    return (
      <div className="empty">
        <h1>Открой проект</h1>
        <p className="muted">Выбери папку с кодом слева. Claude Code будет работать только в ней.</p>
      </div>
    )
  }

  return (
    <div className="chat">
      <div className="timeline" data-testid="timeline">
        {items.length === 0 && (
          <div className="empty small-empty">
            <p className="muted">
              {sessionKey ? 'Сессия готова.' : 'Новая сессия начнётся с первого сообщения.'} Проект:{' '}
              <span className="mono">{project.path}</span>
            </p>
          </div>
        )}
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

function Item({ item }: { item: TimelineItem }): React.JSX.Element {
  switch (item.kind) {
    case 'user':
      return <div className="msg msg-user">{item.text}</div>
    case 'text':
      return <div className="msg msg-agent">{item.text}</div>
    case 'tool':
      return <ToolCard item={item} />
    case 'permission':
      return <PermissionCard item={item} />
    case 'result':
      return (
        <div className={`result ${item.ok ? '' : 'result-bad'}`} data-testid="result">
          {item.ok ? 'Готово' : `Завершено с ошибкой (${item.subtype})`} · {(item.durationMs / 1000).toFixed(1)} с · ходов:{' '}
          {item.turns}
          {item.costUsd !== null ? ` · $${item.costUsd.toFixed(4)}` : ''}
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
  const [text, setText] = useState('')
  const runState = useVesper((s) => s.runState)
  const { send, stop } = useVesper.getState()
  const running = runState === 'running'

  const submit = (): void => {
    const t = text.trim()
    if (!t || running) return
    setText('')
    void send(t)
  }

  return (
    <div className="composer">
      <textarea
        value={text}
        placeholder="Опиши задачу для Claude Code…  (Enter — отправить, Shift+Enter — новая строка)"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            submit()
          } else if (e.key === 'Escape' && running) {
            void stop()
          }
        }}
        rows={3}
        data-testid="composer"
      />
      {running ? (
        <button className="btn btn-danger" onClick={() => void stop()} data-testid="stop">
          Стоп
        </button>
      ) : (
        <button className="btn" onClick={submit} disabled={!text.trim()} data-testid="send">
          Отправить
        </button>
      )}
    </div>
  )
}
