import { useEffect } from 'react'
import './editor/monaco'
import { Center } from './components/Center'
import { Diagnostics } from './components/Diagnostics'
import { Settings } from './components/Settings'
import { Sidebar } from './components/Sidebar'
import { useVesper } from './state/store'
import { useWorkspace } from './state/workspace'

export function App(): React.JSX.Element {
  const view = useVesper((s) => s.view)
  const account = useVesper((s) => s.account)
  const meta = useVesper((s) => s.meta)

  useEffect(() => {
    void useVesper.getState().loadProjects()
    const offAgent = window.vesper.agent.onEvent(({ sessionKey, event }) => useVesper.getState().handleEvent(sessionKey, event))
    const offFs = window.vesper.fs.onChanged(({ root, paths }) => {
      if (root === useWorkspace.getState().root) void useWorkspace.getState().onFsChanged(paths)
    })
    const onKey = (e: KeyboardEvent): void => {
      if (e.ctrlKey && e.key === '`') {
        e.preventDefault()
        useWorkspace.getState().toggleTerminal()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      offAgent()
      offFs()
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <div className="app">
      <header className="titlebar">
        <span className="brand">
          <span className="brand-mark" aria-hidden />
          Vesper
        </span>
        <span className="titlebar-meta" data-testid="session-meta">
          {[meta?.model, account, meta?.agentVersion && `Claude Code ${meta.agentVersion}`].filter(Boolean).join(' · ')}
        </span>
      </header>
      <div className="workspace">
        <Sidebar />
        <main className="content">
          {view === 'chat' && <Center />}
          {view === 'diagnostics' && (
            <div className="scroll-pad">
              <Diagnostics />
            </div>
          )}
          {view === 'settings' && (
            <div className="scroll-pad">
              <Settings />
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
