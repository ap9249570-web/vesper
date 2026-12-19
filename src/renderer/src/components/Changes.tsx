import { DiffEditor } from '@monaco-editor/react'
import { useEffect, useState } from 'react'
import type { GitDiff } from '@shared/workspace'
import { EDITOR_OPTIONS, languageFor } from '../editor/monaco'
import { useWorkspace } from '../state/workspace'

const LABEL: Record<string, string> = { '??': 'новый', ' M': 'изменён', 'M ': 'изменён', MM: 'изменён', ' D': 'удалён', 'D ': 'удалён', 'A ': 'добавлен', AM: 'добавлен' }

export function Changes(): React.JSX.Element {
  const { git, root, refreshGit } = useWorkspace()
  const [selected, setSelected] = useState<string | null>(null)
  const [diff, setDiff] = useState<GitDiff | null>(null)
  const [error, setError] = useState<string | null>(null)
  const files = git?.files ?? []
  const current = selected && files.some((f) => f.path === selected) ? selected : (files[0]?.path ?? null)

  useEffect(() => {
    if (!root || !current) return
    let alive = true
    window.vesper.git
      .diff(root, current)
      .then((d) => alive && setDiff(d))
      .catch((e: unknown) => alive && setError(String(e)))
    return () => {
      alive = false
    }
  }, [root, current, git])

  if (!git) return <div className="empty muted">Загружаю статус git…</div>
  if (!git.isRepo)
    return (
      <div className="empty">
        <h1>Нет git-репозитория</h1>
        <p className="muted">Просмотр и откат изменений работают через git. Выполни в терминале <span className="mono">git init</span> и сделай первый коммит.</p>
      </div>
    )
  if (files.length === 0) return <div className="empty muted">Нет незакоммиченных изменений</div>

  const restore = async (path: string): Promise<void> => {
    if (!root) return
    try {
      await window.vesper.git.restore(root, path)
      await refreshGit()
    } catch (e) {
      setError(String(e))
    }
  }

  return (
    <div className="changes" data-testid="changes">
      <div className="changes-list">
        <div className="pane-head">
          <span>Изменения ({files.length})</span>
        </div>
        {files.map((f) => (
          <div key={f.path} className={`change-row ${current === f.path ? 'active' : ''}`}>
            <button className="change-name" onClick={() => setSelected(f.path)} title={f.path}>
              <span className="mono">{f.path}</span>
              <span className="muted small">{LABEL[f.code] ?? f.code}</span>
            </button>
            <button className="link-btn" onClick={() => void restore(f.path)} title="Вернуть к последнему коммиту">
              Откатить
            </button>
          </div>
        ))}
        {error && <div className="error-banner small">{error}</div>}
      </div>
      <div className="changes-diff">
        {diff && current && diff.path === current && (
          <DiffEditor
            theme="vesper-dark"
            language={languageFor(current)}
            original={diff.original}
            modified={diff.modified}
            options={{ ...EDITOR_OPTIONS, readOnly: true, renderSideBySide: true }}
          />
        )}
      </div>
    </div>
  )
}
