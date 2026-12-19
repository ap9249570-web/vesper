import Editor from '@monaco-editor/react'
import { EDITOR_OPTIONS, languageFor } from '../editor/monaco'
import { useWorkspace } from '../state/workspace'

export function FileEditor({ path }: { path: string }): React.JSX.Element {
  const file = useWorkspace((s) => s.files.find((f) => f.path === path))
  const { editFile, saveFile } = useWorkspace.getState()
  if (!file) return <div className="empty muted">Файл закрыт</div>
  if (!file.editable) return <div className="empty muted">{file.reason ?? 'Файл нельзя открыть в редакторе'}</div>
  return (
    <div
      className="editor-host"
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault()
          void saveFile(path)
        }
      }}
    >
      <Editor
        path={path}
        theme="vesper-dark"
        language={languageFor(path)}
        value={file.content}
        onChange={(v) => editFile(path, v ?? '')}
        options={EDITOR_OPTIONS}
      />
    </div>
  )
}
