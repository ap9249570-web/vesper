import { useEffect, useMemo, useRef, useState } from 'react'
import { Activity, FolderOpen, FolderTree, MessageSquare, Plus, Puzzle, Search, Settings, Sparkles, SquareTerminal, Wrench } from 'lucide-react'
import { useVesper } from '../state/store'
import { useWorkspace } from '../state/workspace'

interface Command {
  id: string
  group: string
  label: string
  hint?: string
  icon: React.ComponentType<{ size?: number }>
  run(): void
}

function buildCommands(): Command[] {
  const v = useVesper.getState()
  const ws = useWorkspace.getState()
  const inChat = (fn: () => void) => () => {
    v.setView('chat')
    fn()
  }
  const cmds: Command[] = []
  if (v.project) {
    cmds.push({ id: 'new', group: 'Действия', label: 'Новый чат', hint: 'Ctrl N', icon: Plus, run: () => void v.startSession() })
    cmds.push({ id: 'tree', group: 'Действия', label: 'Показать или скрыть файлы', hint: 'Ctrl B', icon: FolderTree, run: inChat(ws.toggleTree) })
    cmds.push({ id: 'term', group: 'Действия', label: 'Показать или скрыть терминал', hint: 'Ctrl `', icon: SquareTerminal, run: inChat(ws.toggleTerminal) })
  }
  cmds.push({ id: 'open', group: 'Действия', label: 'Открыть папку…', icon: FolderOpen, run: () => void v.openFolder() })
  cmds.push(
    { id: 'v-plugins', group: 'Разделы', label: 'Плагины', icon: Puzzle, run: () => v.setView('plugins') },
    { id: 'v-mcp', group: 'Разделы', label: 'Инструменты (MCP): браузер, управление Windows…', icon: Wrench, run: () => v.setView('mcp') },
    { id: 'v-skills', group: 'Разделы', label: 'Скиллы и команды', icon: Sparkles, run: () => v.setView('skills') },
    { id: 'v-settings', group: 'Разделы', label: 'Настройки', icon: Settings, run: () => v.setView('settings') },
    { id: 'v-diag', group: 'Разделы', label: 'Диагностика', icon: Activity, run: () => v.setView('diagnostics') }
  )
  for (const s of v.sessions) {
    cmds.push({ id: `s-${s.id}`, group: 'Чаты', label: s.title, icon: MessageSquare, run: () => void v.startSession(s.id) })
  }
  for (const p of v.projects) {
    if (p.path === v.project?.path) continue
    cmds.push({ id: `p-${p.path}`, group: 'Проекты', label: p.name, hint: p.path, icon: FolderOpen, run: () => void v.selectProject(p) })
  }
  return cmds
}

function Palette(): React.JSX.Element {
  const setPalette = useVesper((s) => s.setPalette)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const [commands] = useState(buildCommands)
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return commands.filter((c) => words.every((w) => `${c.label} ${c.hint ?? ''} ${c.group}`.toLowerCase().includes(w)))
  }, [commands, query])
  const active = Math.min(index, Math.max(shown.length - 1, 0))

  useEffect(() => {
    listRef.current?.querySelector('.palette-item.active')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const run = (c: Command | undefined): void => {
    if (!c) return
    setPalette(false)
    c.run()
  }
  const onKey = (e: React.KeyboardEvent): void => {
    if (e.key === 'Escape') setPalette(false)
    else if (e.key === 'ArrowDown') setIndex((active + 1) % Math.max(shown.length, 1))
    else if (e.key === 'ArrowUp') setIndex((active - 1 + shown.length) % Math.max(shown.length, 1))
    else if (e.key === 'Enter') run(shown[active])
    else return
    e.preventDefault()
  }

  return (
    <div className="palette-backdrop" onMouseDown={() => setPalette(false)}>
      <div className="palette" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKey} data-testid="palette">
        <div className="palette-search">
          <Search size={16} />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setIndex(0)
            }}
            placeholder="Найти чат, проект или действие…"
            data-testid="palette-input"
          />
          <kbd>Esc</kbd>
        </div>
        <div className="palette-list" ref={listRef}>
          {shown.length === 0 && <p className="hint-text palette-empty">Ничего не найдено.</p>}
          {shown.map((c, i) => {
            const header = i === 0 || shown[i - 1]?.group !== c.group ? c.group : null
            const Icon = c.icon
            return (
              <div key={c.id}>
                {header && <div className="palette-group">{header}</div>}
                <button
                  className={`palette-item ${i === active ? 'active' : ''}`}
                  onMouseMove={() => i !== active && setIndex(i)}
                  onClick={() => run(c)}
                  data-testid="palette-item"
                >
                  <Icon size={15} />
                  <span className="palette-label">{c.label}</span>
                  {c.hint && <span className="palette-hint">{c.hint}</span>}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// Ctrl+K: one place to jump to any chat, project or section.
export function CommandPalette(): React.JSX.Element | null {
  const open = useVesper((s) => s.paletteOpen)
  return open ? <Palette /> : null
}
