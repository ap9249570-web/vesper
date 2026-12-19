import { useVesper } from '../state/store'

const LABELS: Record<string, string> = {
  plugins: 'Плагины',
  mcp: 'Инструменты',
  skills: 'Скиллы и команды',
  settings: 'Настройки',
  diagnostics: 'Диагностика'
}

// Replaces the OS title bar: a draggable strip that blends into the app. Window buttons are drawn by the OS on top.
export function TitleBar(): React.JSX.Element {
  const project = useVesper((s) => s.project)
  const view = useVesper((s) => s.view)
  const where = view === 'chat' ? project?.name : LABELS[view]
  return (
    <div className="titlebar" data-testid="titlebar">
      <span className="titlebar-text" key={`${view}-${where ?? ''}`}>
        <b>Vesper</b>
        {where && <span className="titlebar-sep">/</span>}
        {where && <span>{where}</span>}
      </span>
    </div>
  )
}
