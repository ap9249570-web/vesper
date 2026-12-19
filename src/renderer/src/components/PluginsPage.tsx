import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, ExternalLink, Plus, Puzzle, RefreshCw, Store, Trash2 } from 'lucide-react'
import type { CatalogPlugin, InstalledPlugin, PluginsState } from '@shared/plugins'
import { useVesper } from '../state/store'

type Tab = 'installed' | 'catalog' | 'markets'
const PAGE = 60

const errText = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))

function Toggle({ on, busy, onChange }: { on: boolean; busy: boolean; onChange(v: boolean): void }): React.JSX.Element {
  return (
    <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} disabled={busy} onClick={() => onChange(!on)} data-testid="plugin-toggle">
      <span className="knob" />
    </button>
  )
}

export function PluginsPage(): React.JSX.Element {
  const [tab, setTab] = useState<Tab>('installed')
  const [state, setState] = useState<PluginsState | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [changed, setChanged] = useState(false)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [source, setSource] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setState(await window.vesper.plugins.state())
      setError(null)
    } catch (e) {
      setError(errText(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let alive = true
    window.vesper.plugins.state().then(
      (s) => alive && (setState(s), setLoading(false)),
      (e: unknown) => alive && (setError(errText(e)), setLoading(false))
    )
    return () => {
      alive = false
    }
  }, [])

  /** Runs one plugin action, then re-reads the real state from Claude Code. */
  const act = async (key: string, fn: () => Promise<unknown>): Promise<void> => {
    setBusy(key)
    setError(null)
    try {
      const res = await fn()
      if (res !== false) {
        setChanged(true)
        await load()
        if (useVesper.getState().project) void useVesper.getState().inspect(true)
      }
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(null)
    }
  }

  const catalog = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const all = state?.available ?? []
    return words.length ? all.filter((p) => words.every((w) => `${p.name} ${p.description} ${p.marketplace}`.toLowerCase().includes(w))) : all
  }, [state, query])

  const installed = state?.installed ?? []
  const markets = state?.marketplaces ?? []

  return (
    <section className="page">
      <div className="page-head">
        <div className="page-icon">
          <Puzzle size={20} />
        </div>
        <div className="page-head-text">
          <h1>Плагины</h1>
          <p className="muted">Плагины добавляют агенту скиллы, команды, субагентов и MCP-серверы. Всё ставится через менеджер плагинов Claude Code, так что они общие с Claude Code в терминале.</p>
        </div>
        <button className="btn btn-ghost" disabled={loading} onClick={() => void load()}>
          <RefreshCw size={14} className={loading ? 'spin' : ''} /> Обновить
        </button>
      </div>

      <div className="seg" role="tablist">
        <button className={tab === 'installed' ? 'on' : ''} onClick={() => setTab('installed')} data-testid="plugins-tab-installed">
          Установленные <span className="section-count">{installed.length}</span>
        </button>
        <button className={tab === 'catalog' ? 'on' : ''} onClick={() => setTab('catalog')} data-testid="plugins-tab-catalog">
          Каталог <span className="section-count">{state?.available.length ?? 0}</span>
        </button>
        <button className={tab === 'markets' ? 'on' : ''} onClick={() => setTab('markets')} data-testid="plugins-tab-markets">
          Маркетплейсы
        </button>
      </div>

      {changed && <div className="note">Изменения подхватятся в следующем новом чате.</div>}
      {error && <div className="error-banner">{error}</div>}
      {loading && !state && <p className="muted">Спрашиваю Claude Code про плагины…</p>}

      {state && tab === 'installed' && (
        <>
          {installed.length === 0 && (
            <p className="muted">
              Плагинов пока нет. Загляни в <button className="link" onClick={() => setTab('catalog')}>каталог</button>.
            </p>
          )}
          <div className="list">
            {installed.map((p: InstalledPlugin) => {
              const [name, market] = p.id.split('@')
              const managed = !['user', 'project', 'local'].includes(p.scope)
              return (
                <div key={p.id} className="row-card" data-testid="installed-plugin">
                  <div className="row-main">
                    <div className="card-title">{name}</div>
                    <div className="muted small mono">
                      {market} · v{p.version} · {managed ? 'управляется аккаунтом' : p.scope}
                    </div>
                  </div>
                  <Toggle on={p.enabled} busy={busy === p.id || managed} onChange={(v) => void act(p.id, () => window.vesper.plugins.setEnabled(p.id, v))} />
                  {!managed && (
                    <button className="icon-btn" title="Удалить" disabled={busy === p.id} onClick={() => void act(p.id, () => window.vesper.plugins.uninstall(p.id, p.scope))}>
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}

      {state && tab === 'catalog' && (
        <>
          <div className="search-box">
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setLimit(PAGE)
              }}
              placeholder="Поиск: git, figma, тесты, python…"
              data-testid="catalog-search"
            />
            <span className="muted small">{catalog.length}</span>
          </div>
          {state.available.length === 0 && <p className="muted">Каталог пуст. Добавь маркетплейс на вкладке «Маркетплейсы».</p>}
          <div className="card-grid">
            {catalog.slice(0, limit).map((p: CatalogPlugin, i) => (
              <div key={p.id} className="card plugin-card" style={{ animationDelay: `${Math.min(i, 20) * 15}ms` }} data-testid="catalog-plugin">
                <div className="card-title">{p.name}</div>
                <div className="muted small mono">
                  {p.marketplace}
                  {p.version ? ` · v${p.version}` : ''}
                </div>
                <div className="muted small clamp">{p.description || 'Без описания'}</div>
                <div className="card-actions">
                  <button className="btn btn-primary btn-sm" disabled={busy !== null} onClick={() => void act(p.id, () => window.vesper.plugins.install(p.id, p.sourceUrl))}>
                    {busy === p.id ? <RefreshCw size={13} className="spin" /> : <Download size={13} />} {busy === p.id ? 'Ставлю…' : 'Установить'}
                  </button>
                  {p.sourceUrl && (
                    <a className="btn btn-ghost btn-sm" href={p.sourceUrl} target="_blank" rel="noreferrer" title={p.sourceUrl}>
                      <ExternalLink size={13} /> Код
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
          {catalog.length > limit && (
            <button className="btn btn-ghost more" onClick={() => setLimit(limit + PAGE)}>
              Показать ещё ({catalog.length - limit})
            </button>
          )}
        </>
      )}

      {state && tab === 'markets' && (
        <>
          <form
            className="search-box"
            onSubmit={(e) => {
              e.preventDefault()
              const src = source.trim()
              if (src) void act('market-add', () => window.vesper.plugins.addMarketplace(src)).then(() => setSource(''))
            }}
          >
            <Store size={15} className="muted" />
            <input value={source} onChange={(e) => setSource(e.target.value)} placeholder="owner/repo, ссылка на git или путь к папке" data-testid="market-source" />
            <button className="btn btn-sm" disabled={!source.trim() || busy !== null}>
              <Plus size={13} /> Добавить
            </button>
          </form>
          <p className="muted small">Маркетплейс это каталог плагинов, обычно репозиторий на GitHub. Встроенный каталог Claude Code доступен всегда.</p>
          <div className="list">
            {markets.map((m) => (
              <div key={m.name} className="row-card">
                <div className="row-main">
                  <div className="card-title">{m.name}</div>
                  <div className="muted small mono">{m.source}</div>
                </div>
                <button className="icon-btn" title="Убрать" disabled={busy !== null} onClick={() => void act(`m-${m.name}`, () => window.vesper.plugins.removeMarketplace(m.name))}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
