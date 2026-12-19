import { useEffect } from 'react'
import './editor/monaco'
import { PluginsPage, SkillsPage } from './components/AgentPages'
import { Center } from './components/Center'
import { McpPage } from './components/McpPage'
import { Diagnostics } from './components/Diagnostics'
import { Settings } from './components/Settings'
import { Sidebar } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { CommandPalette } from './components/CommandPalette'
import { useVesper } from './state/store'
import { useWorkspace } from './state/workspace'

export function App(): React.JSX.Element {
  const view = useVesper((s) => s.view)

  useEffect(() => {
    void useVesper.getState().loadProjects()
    const offAgent = window.vesper.agent.onEvent(({ sessionKey, event }) => useVesper.getState().handleEvent(sessionKey, event))
    const offOllama = window.vesper.agent.onOllamaProgress((p) => useVesper.getState().onOllamaProgress(p))
    const offFs = window.vesper.fs.onChanged(({ root, paths }) => {
      if (root === useWorkspace.getState().root) void useWorkspace.getState().onFsChanged(paths)
    })
    const onKey = (e: KeyboardEvent): void => {
      if (!e.ctrlKey) return
      const k = e.key.toLowerCase()
      if (k === 'k') useVesper.getState().setPalette(!useVesper.getState().paletteOpen)
      else if (e.key === '`') useWorkspace.getState().toggleTerminal()
      else if (k === 'b') useWorkspace.getState().toggleTree()
      else if (k === 'n' && useVesper.getState().project) void useVesper.getState().startSession()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      offAgent()
      offOllama()
      offFs()
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <div className="app">
      <div className="backdrop" aria-hidden>
        <div className="aurora a1" />
        <div className="aurora a2" />
        <div className="pattern" />
      </div>
      <TitleBar />
      <Sidebar />
      <CommandPalette />
      <main className="content" key={view}>
        {view === 'chat' && <Center />}
        {view === 'plugins' && <PluginsPage />}
        {view === 'skills' && <SkillsPage />}
        {view === 'mcp' && <McpPage />}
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
  )
}
