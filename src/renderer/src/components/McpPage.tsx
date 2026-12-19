import { useCallback, useEffect, useState } from 'react'
import { ChevronRight, Globe, Plus, RefreshCw, Terminal, Trash2, Wrench, Zap } from 'lucide-react'
import type { McpServerInfo, McpState } from '@shared/mcp'
import { useVesper } from '../state/store'

const errText = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))

const STATUS: Record<McpServerInfo['status'], { label: string; cls: string }> = {
  connected: { label: 'работает', cls: 'pill-on' },
  pending: { label: 'подключается…', cls: '' },
  failed: { label: 'ошибка', cls: 'pill-bad' },
  'needs-auth': { label: 'нужен вход', cls: 'pill-warn' },
  disabled: { label: 'выключен', cls: '' }
}

const EDITABLE = new Set(['user', 'project', 'local'])

function ServerRow({ s, busy, onRemove }: { s: McpServerInfo; busy: boolean; onRemove(): void }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const st = STATUS[s.status]
  const editable = s.scope !== null && EDITABLE.has(s.scope) && s.source !== 'plugin'
  return (
    <div className="row-card col" data-testid="mcp-server">
      <div className="row-line">
        <button className="row-expand" onClick={() => setOpen(!open)} disabled={s.tools.length === 0} aria-expanded={open}>
          <ChevronRight size={14} className={`chev ${open ? 'open' : ''}`} />
        </button>
        <div className="row-main">
          <div className="card-title">{s.name}</div>
          <div className="muted small mono" title={s.target}>
            {s.source === 'plugin' ? 'из плагина' : (s.scope ?? '—')} · {s.tools.length} инстр. {s.target && `· ${s.target}`}
          </div>
        </div>
        <span className={`pill ${st.cls}`}>{st.label}</span>
        {editable && (
          <button className="icon-btn" title="Отключить" disabled={busy} onClick={onRemove}>
            <Trash2 size={15} />
          </button>
        )}
      </div>
      {s.error && <div className="mono small bad-text">{s.error}</div>}
      {s.status === 'needs-auth' && <div className="muted small">Войди в этот сервер командой /mcp в Claude Code в терминале, потом обнови список.</div>}
      {open && (
        <div className="tool-list">
          {s.tools.map((t) => (
            <div key={t.name} className="tool-item">
              <span className="mono">{t.name}</span>
              <span className="muted small clamp">{t.description}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function McpPage(): React.JSX.Element {
  const project = useVesper((s) => s.project)
  const cwd = project?.path ?? null
  const [state, setState] = useState<McpState | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [changed, setChanged] = useState(false)
  const [kind, setKind] = useState<'stdio' | 'http'>('stdio')
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setState(await window.vesper.mcp.state(cwd))
      setError(null)
    } catch (e) {
      setError(errText(e))
    } finally {
      setLoading(false)
    }
  }, [cwd])

  useEffect(() => {
    let alive = true
    window.vesper.mcp.state(cwd).then(
      (s) => alive && (setState(s), setError(null), setLoading(false)),
      (e: unknown) => alive && (setError(errText(e)), setLoading(false))
    )
    return () => {
      alive = false
    }
  }, [cwd])

  const act = async (key: string, fn: () => Promise<boolean>): Promise<boolean> => {
    setBusy(key)
    setError(null)
    try {
      const ok = await fn()
      if (ok) {
        setChanged(true)
        await load()
      }
      return ok
    } catch (e) {
      setError(errText(e))
      return false
    } finally {
      setBusy(null)
    }
  }

  const servers = state?.servers ?? []
  const have = new Set(servers.map((s) => s.name))

  return (
    <section className="page">
      <div className="page-head">
        <div className="page-icon">
          <Wrench size={20} />
        </div>
        <div className="page-head-text">
          <h1>Инструменты (MCP)</h1>
          <p className="muted">
            MCP-серверы дают агенту новые руки: браузер, управление окнами, базы данных, сервисы. Статус проверяется у настоящего агента{project ? ` в проекте ${project.name}` : ''}.
          </p>
        </div>
        <button className="btn btn-ghost" disabled={loading} onClick={() => void load()}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} /> Обновить
        </button>
      </div>

      {changed && <div className="note">Новые инструменты появятся у агента в следующем новом чате.</div>}
      {error && <div className="error-banner">{error}</div>}

      <h2 className="sub">Готовые наборы</h2>
      <div className="card-grid">
        {(state?.presets ?? []).map((p, i) => {
          const on = have.has(p.id)
          return (
            <div key={p.id} className="card plugin-card" style={{ animationDelay: `${i * 30}ms` }} data-testid="mcp-preset">
              <div className="card-title">
                <Zap size={14} /> {p.title}
              </div>
              <div className="muted small">{p.description}</div>
              {p.requires && <div className="muted small">Нужно: {p.requires}</div>}
              {p.warning && <div className="small warn-text">{p.warning}</div>}
              <div className="card-actions">
                {on ? (
                  <span className="pill pill-on">подключён</span>
                ) : (
                  <button className="btn btn-primary btn-sm" disabled={busy !== null} onClick={() => void act(p.id, () => window.vesper.mcp.addPreset(p.id))}>
                    {busy === p.id ? <RefreshCw size={13} className="spin" /> : <Plus size={13} />} Подключить
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <h2 className="sub">
        Подключённые серверы · {servers.length} {loading && <RefreshCw size={12} className="spin" />}
      </h2>
      {loading && !state && <p className="muted">Запускаю агента и проверяю серверы, это до 20 секунд…</p>}
      {state && servers.length === 0 && <p className="muted">Пока ни одного. Подключи готовый набор выше или свой сервер ниже.</p>}
      <div className="list">
        {servers.map((s) => (
          <ServerRow key={s.name} s={s} busy={busy !== null} onRemove={() => void act(`rm-${s.name}`, () => window.vesper.mcp.remove(s.name, s.scope, cwd))} />
        ))}
      </div>

      <h2 className="sub">Свой сервер</h2>
      <form
        className="mcp-form"
        onSubmit={(e) => {
          e.preventDefault()
          const input = kind === 'http' ? { type: 'http' as const, name: name.trim(), url: target.trim() } : { type: 'stdio' as const, name: name.trim(), command: target.trim() }
          void act('custom', () => window.vesper.mcp.addCustom(input)).then((ok) => {
            if (ok) {
              setName('')
              setTarget('')
            }
          })
        }}
      >
        <div className="seg">
          <button type="button" className={kind === 'stdio' ? 'on' : ''} onClick={() => setKind('stdio')}>
            <Terminal size={13} /> Команда
          </button>
          <button type="button" className={kind === 'http' ? 'on' : ''} onClick={() => setKind('http')}>
            <Globe size={13} /> Адрес (HTTP)
          </button>
        </div>
        <div className="mcp-fields">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="имя, например my-db" data-testid="mcp-name" />
          <input
            className="input grow"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder={kind === 'http' ? 'https://example.com/mcp' : 'npx -y @scope/server --flag'}
            data-testid="mcp-target"
          />
          <button className="btn" disabled={!name.trim() || !target.trim() || busy !== null}>
            <Plus size={14} /> Подключить
          </button>
        </div>
      </form>
    </section>
  )
}
