import { FolderTree, TerminalSquare } from 'lucide-react'
import { Group, Panel, Separator, useDefaultLayout } from 'react-resizable-panels'
import { useVesper } from '../state/store'
import { useWorkspace } from '../state/workspace'
import { Changes } from './Changes'
import { Chat } from './Chat'
import { FileEditor } from './FileEditor'
import { FileTree } from './FileTree'
import { TerminalPanel } from './TerminalPanel'

function Tabs(): React.JSX.Element {
  const { files, active, git, setActive, closeFile } = useWorkspace()
  const changes = git?.isRepo ? git.files.length : 0
  return (
    <div className="tabs" role="tablist">
      <button role="tab" className={`tab ${active.kind === 'chat' ? 'active' : ''}`} onClick={() => setActive({ kind: 'chat' })}>
        Чат
      </button>
      <button
        role="tab"
        className={`tab ${active.kind === 'changes' ? 'active' : ''}`}
        onClick={() => setActive({ kind: 'changes' })}
        data-testid="tab-changes"
      >
        Изменения{changes ? <span className="tab-count">{changes}</span> : null}
      </button>
      {files.map((f) => {
        const isActive = active.kind === 'file' && active.path === f.path
        const dirty = f.content !== f.saved
        return (
          <div key={f.path} className={`tab tab-file ${isActive ? 'active' : ''}`} title={f.path}>
            <button role="tab" className="tab-label" onClick={() => setActive({ kind: 'file', path: f.path })}>
              {f.path.split('/').pop()}
              {dirty && <span className="tab-dirty" aria-label="не сохранён">●</span>}
            </button>
            <button className="tab-close" aria-label={`Закрыть ${f.path}`} onClick={() => closeFile(f.path)}>
              ×
            </button>
          </div>
        )
      })}
    </div>
  )
}

export function Center(): React.JSX.Element {
  const project = useVesper((s) => s.project)
  const { active, terminalOpen, toggleTerminal, treeOpen, toggleTree } = useWorkspace()
  const meta = useVesper((s) => s.meta)
  const account = useVesper((s) => s.account)
  const outer = useDefaultLayout({ id: 'vesper-outer', storage: localStorage, onlySaveAfterUserInteractions: true, panelIds: treeOpen ? ['tree', 'center'] : ['center'] })
  const inner = useDefaultLayout({ id: 'vesper-inner', storage: localStorage, onlySaveAfterUserInteractions: true, panelIds: terminalOpen ? ['main', 'term'] : ['main'] })

  if (!project) return <Chat />

  return (
    <Group orientation="horizontal" id="outer" defaultLayout={outer.defaultLayout} onLayoutChanged={outer.onLayoutChanged}>
      {treeOpen && (
        <>
          <Panel id="tree" defaultSize="22" minSize={180}>
            <div className="slide-left">
              <FileTree />
            </div>
          </Panel>
          <Separator className="sep sep-v" />
        </>
      )}
      <Panel id="center" minSize={320}>
        <Group orientation="vertical" id="inner" defaultLayout={inner.defaultLayout} onLayoutChanged={inner.onLayoutChanged}>
          <Panel id="main" minSize={160}>
            <div className="center">
              <div className="center-bar">
                <Tabs />
                <span className="center-meta muted small" data-testid="session-meta">
                  {[meta?.model, account].filter(Boolean).join(' · ')}
                </span>
                <button className={`tool-toggle ${treeOpen ? 'on' : ''}`} onClick={toggleTree} title="Файлы проекта (Ctrl+B)" data-testid="toggle-tree">
                  <FolderTree size={15} /> Файлы
                </button>
                <button className={`tool-toggle ${terminalOpen ? 'on' : ''}`} onClick={toggleTerminal} title="Терминал (Ctrl+`)" data-testid="toggle-terminal">
                  <TerminalSquare size={15} /> Терминал
                </button>
              </div>
              <div className="center-body">
                <div className="tab-view" key={active.kind === 'file' ? `f:${active.path}` : active.kind}>
                  {active.kind === 'chat' && <Chat />}
                  {active.kind === 'changes' && <Changes />}
                  {active.kind === 'file' && <FileEditor path={active.path} />}
                </div>
              </div>
            </div>
          </Panel>
          {terminalOpen && (
            <>
              <Separator className="sep sep-h" />
              <Panel id="term" defaultSize="30" minSize={80}>
                <div className="slide-up">
                  <TerminalPanel cwd={project.path} />
                </div>
              </Panel>
            </>
          )}
        </Group>
      </Panel>
    </Group>
  )
}
