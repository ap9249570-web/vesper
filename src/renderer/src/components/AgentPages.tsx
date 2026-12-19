import { RefreshCw, Sparkles, Bot } from 'lucide-react'
import { useEffect } from 'react'
import { useVesper } from '../state/store'

function useInspection(): ReturnType<typeof useVesper.getState>['inspection'] {
  const project = useVesper((s) => s.project)
  const inspection = useVesper((s) => s.inspection)
  useEffect(() => {
    if (project) void useVesper.getState().inspect()
  }, [project])
  return inspection
}

export function Header({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }): React.JSX.Element {
  const loading = useVesper((s) => s.inspection?.loading)
  return (
    <div className="page-head">
      <div className="page-icon">{icon}</div>
      <div className="page-head-text">
        <h1>{title}</h1>
        <p className="muted">{text}</p>
      </div>
      <button className="btn btn-ghost" disabled={loading} onClick={() => void useVesper.getState().inspect(true)}>
        <RefreshCw size={14} className={loading ? 'spin' : ''} /> Обновить
      </button>
    </div>
  )
}

function State(): React.JSX.Element | null {
  const project = useVesper((s) => s.project)
  const inspection = useVesper((s) => s.inspection)
  if (!project) return <p className="muted">Выбери проект: список зависит от папки, в которой работает агент.</p>
  if (!inspection || inspection.loading) return <p className="muted">Спрашиваю Claude Code, что он загружает…</p>
  if (inspection.error) return <div className="error-banner">{inspection.error}</div>
  return null
}

export { PluginsPage } from './PluginsPage'

export function SkillsPage(): React.JSX.Element {
  const inspection = useInspection()
  const { setView, setDraft } = useVesper.getState()
  const commands = inspection?.data?.commands ?? []
  const agents = inspection?.data?.agents ?? []
  return (
    <section className="page">
      <Header
        icon={<Sparkles size={20} />}
        title="Скиллы и команды"
        text="Скиллы, команды и субагенты, которые Claude Code загружает в этом проекте: твои, проектные и из плагинов. Встроенные команды не показаны."
      />
      <State />
      {inspection?.data && (
        <>
          <h2 className="sub">Скиллы и команды · {commands.length}</h2>
          {commands.length === 0 && <p className="muted">Своих скиллов и команд пока нет.</p>}
          <div className="card-grid">
            {commands.map((c, i) => (
              <button
                key={c.name}
                className="card card-click"
                style={{ animationDelay: `${i * 20}ms` }}
                title="Вставить в чат"
                onClick={() => {
                  setDraft(`/${c.name} `)
                  setView('chat')
                }}
              >
                <div className="card-title mono">/{c.name}</div>
                <div className="muted small clamp">{c.description || 'Без описания'}</div>
              </button>
            ))}
          </div>
          <h2 className="sub">Субагенты · {agents.length}</h2>
          <div className="card-grid">
            {agents.map((a, i) => (
              <div key={a.name} className="card" style={{ animationDelay: `${i * 20}ms` }}>
                <div className="card-title">
                  <Bot size={14} /> {a.name}
                </div>
                <div className="muted small clamp">{a.description}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
