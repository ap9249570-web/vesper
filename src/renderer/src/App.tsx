import { useEffect } from 'react'
import { Chat } from './components/Chat'
import { Diagnostics } from './components/Diagnostics'
import { Settings } from './components/Settings'
import { Sidebar } from './components/Sidebar'
import { useVesper } from './state/store'

export function App(): React.JSX.Element {
  const view = useVesper((s) => s.view)
  const account = useVesper((s) => s.account)
  const meta = useVesper((s) => s.meta)

  useEffect(() => {
    void useVesper.getState().loadProjects()
    return window.vesper.agent.onEvent(({ sessionKey, event }) => useVesper.getState().handleEvent(sessionKey, event))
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
          {view === 'chat' && <Chat />}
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
