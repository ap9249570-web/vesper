import { useVesper } from '../state/store'

function timeAgo(ms: number): string {
  const min = Math.round((Date.now() - ms) / 60_000)
  if (min < 1) return 'только что'
  if (min < 60) return `${min} мин назад`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} ч назад`
  return new Date(ms).toLocaleDateString()
}

export function Sidebar(): React.JSX.Element {
  const { projects, project, sessions, meta, resumedId, view } = useVesper()
  const { openFolder, selectProject, startSession, setView } = useVesper.getState()
  const activeId = meta?.sessionId ?? resumedId

  return (
    <aside className="sidebar">
      <button className="btn btn-block" onClick={() => void openFolder()} data-testid="open-folder">
        Открыть папку…
      </button>

      <nav className="side-section" aria-label="Проекты">
        <h2>Проекты</h2>
        {projects.length === 0 && <p className="muted small">Пока нет. Открой папку с кодом.</p>}
        {projects.map((p) => (
          <button
            key={p.path}
            className={`side-item ${project?.path === p.path ? 'active' : ''}`}
            title={p.path}
            onClick={() => void selectProject(p)}
            data-testid="project-item"
          >
            <span className="side-item-title">{p.name}</span>
            <span className="side-item-sub mono">{p.path}</span>
          </button>
        ))}
      </nav>

      {project && (
        <nav className="side-section grow" aria-label="Сессии">
          <div className="side-head">
            <h2>Сессии</h2>
            <button className="link-btn" onClick={() => void startSession()} data-testid="new-session">
              + Новая
            </button>
          </div>
          {sessions.length === 0 && <p className="muted small">В этом проекте ещё нет сессий Claude Code.</p>}
          {sessions.map((s) => (
            <button
              key={s.id}
              className={`side-item ${activeId === s.id ? 'active' : ''}`}
              onClick={() => void startSession(s.id)}
              title={s.title}
            >
              <span className="side-item-title">{s.title}</span>
              <span className="side-item-sub">
                {timeAgo(s.lastModified)}
                {s.gitBranch ? ` · ${s.gitBranch}` : ''}
              </span>
            </button>
          ))}
        </nav>
      )}

      <div className="side-footer">
        <button className={`side-link ${view === 'diagnostics' ? 'active' : ''}`} onClick={() => setView('diagnostics')}>
          Диагностика
        </button>
        <button className={`side-link ${view === 'settings' ? 'active' : ''}`} onClick={() => setView('settings')}>
          Настройки
        </button>
      </div>
    </aside>
  )
}
