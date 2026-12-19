import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  ChevronRight,
  ChevronsUpDown,
  FolderOpen,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Puzzle,
  Search,
  Settings as SettingsIcon,
  Sparkles,
  Trash2,
  Wrench
} from 'lucide-react'
import { useVesper } from '../state/store'
import { VesperMark } from './VesperMark'

function timeAgo(ms: number): string {
  const min = Math.round((Date.now() - ms) / 60_000)
  if (min < 1) return 'только что'
  if (min < 60) return `${min} мин`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} ч`
  const d = Math.round(h / 24)
  return d < 7 ? `${d} дн` : new Date(ms).toLocaleDateString()
}

function ProjectSwitcher({ collapsed }: { collapsed: boolean }): React.JSX.Element {
  const { projects, project } = useVesper()
  const { openFolder, selectProject } = useVesper.getState()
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

  return (
    <div className="switcher" ref={ref}>
      <button className="switcher-btn" onClick={() => setOpen(!open)} title={project?.path ?? 'Выбрать проект'} data-testid="project-switcher">
        <span className="switcher-icon">
          <FolderOpen size={16} />
        </span>
        {!collapsed && (
          <>
            <span className="switcher-text">
              <span className="switcher-label">Проект</span>
              <span className="switcher-name">{project?.name ?? 'Не выбран'}</span>
            </span>
            <ChevronsUpDown size={14} className="muted" />
          </>
        )}
      </button>
      {open && (
        <div className="popover" role="menu">
          {projects.length > 0 && <div className="popover-title">Недавние</div>}
          {projects.map((p, i) => (
            <button
              key={p.path}
              role="menuitem"
              className={`popover-item ${project?.path === p.path ? 'active' : ''}`}
              style={{ animationDelay: `${i * 25}ms` }}
              onClick={() => {
                setOpen(false)
                void selectProject(p)
              }}
              data-testid="project-item"
            >
              <span>{p.name}</span>
              <span className="popover-sub mono">{p.path}</span>
            </button>
          ))}
          <button
            role="menuitem"
            className="popover-item popover-action"
            onClick={() => {
              setOpen(false)
              void openFolder()
            }}
            data-testid="open-folder"
          >
            <FolderOpen size={14} /> Открыть папку…
          </button>
        </div>
      )}
    </div>
  )
}

const NAV = [
  { view: 'plugins', label: 'Плагины', icon: Puzzle },
  { view: 'mcp', label: 'Инструменты (MCP)', icon: Wrench },
  { view: 'skills', label: 'Скиллы и команды', icon: Sparkles },
  { view: 'settings', label: 'Настройки', icon: SettingsIcon },
  { view: 'diagnostics', label: 'Диагностика', icon: Activity }
] as const

export function Sidebar(): React.JSX.Element {
  const { project, sessions, meta, resumedId, view, sidebarCollapsed: collapsed, items } = useVesper()
  const deleteSessions = useVesper((s) => s.deleteSessions)
  const { startSession, setView, toggleSidebar, setPalette } = useVesper.getState()
  const [filter, setFilter] = useState('')
  const [historyOpen, setHistoryOpen] = useState(() => localStorage.getItem('vesper.historyOpen') !== '0')
  const [showAll, setShowAll] = useState(false)
  const toggleHistory = (): void => {
    localStorage.setItem('vesper.historyOpen', historyOpen ? '0' : '1')
    setHistoryOpen(!historyOpen)
  }
  const matched = filter ? sessions.filter((s) => s.title.toLowerCase().includes(filter.toLowerCase())) : sessions
  const RECENT = 8
  const shown = !historyOpen && !collapsed ? [] : filter || showAll ? matched : matched.slice(0, RECENT)
  const activeId = meta?.sessionId ?? resumedId
  const inNewChat = view === 'chat' && !activeId && items.length === 0

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`} data-testid="sidebar">
      <div className="sidebar-top">
        <span className="brand">
          <VesperMark className="brand-mark" />
          {!collapsed && 'Vesper'}
        </span>
        <button className="icon-btn" onClick={toggleSidebar} title={collapsed ? 'Развернуть меню' : 'Свернуть меню'}>
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>
      </div>

      <ProjectSwitcher collapsed={collapsed} />

      <button
        className={`new-chat ${inNewChat ? 'active' : ''}`}
        disabled={!project}
        onClick={() => void startSession()}
        title="Новый чат (Ctrl+N)"
        data-testid="new-session"
      >
        <Plus size={16} />
        {!collapsed && <span>Новый чат</span>}
        {!collapsed && <kbd>Ctrl N</kbd>}
      </button>

      <nav className="history" aria-label="История чатов">
        {!collapsed && (
          <button className="section-title section-toggle" onClick={toggleHistory} aria-expanded={historyOpen} data-testid="history-toggle">
            <ChevronRight size={12} className={`chev ${historyOpen ? 'open' : ''}`} />
            История
            {sessions.length > 0 && <span className="section-count">{sessions.length}</span>}
          </button>
        )}
        {!collapsed && historyOpen && sessions.length > 0 && (
          <button className="history-clear" onClick={() => void deleteSessions(sessions.map((s) => s.id))} title="Удалить все чаты этого проекта" data-testid="history-clear">
            <Trash2 size={12} /> Очистить
          </button>
        )}
        {!collapsed && historyOpen && sessions.length > 3 && (
          <div className="history-search">
            <Search size={13} />
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Поиск по чатам" data-testid="history-search" />
          </div>
        )}
        {filter && shown.length === 0 && !collapsed && <p className="hint-text">Ничего не найдено.</p>}
        {!project && historyOpen && !collapsed && <p className="hint-text">Выбери проект, чтобы увидеть его чаты.</p>}
        {project && historyOpen && sessions.length === 0 && !collapsed && <p className="hint-text">В этом проекте ещё нет чатов.</p>}
        {shown.map((s, i) => {
          const active = view === 'chat' && activeId === s.id
          return (
            <div key={s.id} className="history-row" style={{ animationDelay: `${Math.min(i, 12) * 20}ms` }}>
              <button
                className={`nav-item history-item ${active ? 'active' : ''}`}
                onClick={() => void startSession(s.id)}
                title={s.title}
                data-testid="history-item"
              >
                <MessageSquare size={15} className="nav-icon" />
                {!collapsed && (
                  <>
                    <span className="nav-label">{s.title}</span>
                    <span className="nav-meta">{timeAgo(s.lastModified)}</span>
                  </>
                )}
              </button>
              {!collapsed && (
                <button className="history-del" onClick={() => void deleteSessions([s.id])} title="Удалить чат" data-testid="history-delete">
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          )
        })}
        {!collapsed && historyOpen && !filter && matched.length > RECENT && (
          <button className="show-all" onClick={() => setShowAll(!showAll)} data-testid="history-show-all">
            {showAll ? 'Свернуть' : `Показать все (${matched.length})`}
          </button>
        )}
      </nav>

      <nav className="sidebar-bottom" aria-label="Разделы">
        <button className="nav-item palette-open" onClick={() => setPalette(true)} title="Быстрый поиск (Ctrl+K)" data-testid="open-palette">
          <Search size={16} className="nav-icon" />
          {!collapsed && <span className="nav-label">Быстрый поиск</span>}
          {!collapsed && <kbd>Ctrl K</kbd>}
        </button>
        {NAV.map(({ view: v, label, icon: Icon }) => (
          <button key={v} className={`nav-item ${view === v ? 'active' : ''}`} onClick={() => setView(v)} title={label} data-testid={`nav-${v}`}>
            <Icon size={16} className="nav-icon" />
            {!collapsed && <span className="nav-label">{label}</span>}
          </button>
        ))}
      </nav>
    </aside>
  )
}
