import type { DirEntry } from '@shared/workspace'
import { useWorkspace } from '../state/workspace'

function gitMark(code: string | undefined): string | null {
  if (!code) return null
  if (code === '??') return 'U'
  if (code.includes('D')) return 'D'
  if (code.includes('A')) return 'A'
  if (code.includes('M') || code.includes('R')) return 'M'
  return code.trim() || null
}

function Node({ entry, depth }: { entry: DirEntry; depth: number }): React.JSX.Element {
  const { expanded, children, git, active, toggleDir, openFile } = useWorkspace()
  const isOpen = expanded[entry.path]
  const code = git?.files.find((f) => f.path === entry.path)?.code
  const mark = entry.type === 'file' ? gitMark(code) : null
  const dirty = entry.type === 'dir' && git?.files.some((f) => f.path.startsWith(`${entry.path}/`))
  const selected = active.kind === 'file' && active.path === entry.path
  return (
    <>
      <button
        className={`tree-row ${selected ? 'active' : ''}`}
        style={{ paddingLeft: 8 + depth * 12 }}
        onClick={() => void (entry.type === 'dir' ? toggleDir(entry.path) : openFile(entry.path))}
        title={entry.path}
        data-testid="tree-row"
      >
        <span className="tree-icon" aria-hidden>
          {entry.type === 'dir' ? (isOpen ? '▾' : '▸') : ''}
        </span>
        <span className={`tree-name ${mark ? `git-${mark}` : ''} ${dirty ? 'git-dir' : ''}`}>{entry.name}</span>
        {mark && <span className={`git-badge git-${mark}`}>{mark}</span>}
      </button>
      {entry.type === 'dir' && isOpen && (children[entry.path] ?? []).map((c) => <Node key={c.path} entry={c} depth={depth + 1} />)}
    </>
  )
}

export function FileTree(): React.JSX.Element {
  const { children, root, git, error } = useWorkspace()
  if (!root) return <div className="muted small pad">Проект не открыт</div>
  return (
    <div className="tree" data-testid="file-tree">
      <div className="pane-head">
        <span>Файлы</span>
        {git?.branch && <span className="muted mono small">{git.branch}</span>}
      </div>
      <div className="tree-body">
        {(children[''] ?? []).map((e) => (
          <Node key={e.path} entry={e} depth={0} />
        ))}
        {error && <div className="error-banner small">{error}</div>}
      </div>
    </div>
  )
}
