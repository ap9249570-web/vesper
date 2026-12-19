import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { useEffect, useRef, useState } from 'react'

/** A real shell (PowerShell on Windows) in the project folder, through node-pty in the main process. */
export function TerminalPanel({ cwd }: { cwd: string }): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    const el = host.current
    if (!el) return
    const term = new Terminal({
      fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
      fontSize: 13,
      cursorBlink: true,
      theme: { background: '#0a0a0c', foreground: '#e7e7ee', cursor: '#a78bfa', selectionBackground: '#8b5cf655' }
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(el)
    fit.fit()
    // Layout can settle a frame later (resizable panels); refit then.
    const raf = requestAnimationFrame(() => {
      fit.fit()
      if (id) void window.vesper.terminal.resize(id, term.cols, term.rows)
    })
    let id: string | null = null
    let disposed = false
    const offData = window.vesper.terminal.onData((m) => m.id === id && term.write(m.data))
    const offExit = window.vesper.terminal.onExit((m) => {
      if (m.id === id) setStatus(`Процесс завершился с кодом ${m.exitCode}`)
    })
    window.vesper.terminal
      .create(cwd, term.cols, term.rows)
      .then((newId) => {
        if (disposed) {
          void window.vesper.terminal.kill(newId)
          return
        }
        id = newId
        // The panel may have been laid out while the shell was starting: send the real size now.
        fit.fit()
        void window.vesper.terminal.resize(newId, term.cols, term.rows)
      })
      .catch((e: unknown) => setStatus(`Терминал не запустился: ${e instanceof Error ? e.message : String(e)}`))
    const input = term.onData((d) => id && void window.vesper.terminal.write(id, d))
    const ro = new ResizeObserver(() => {
      fit.fit()
      if (id) void window.vesper.terminal.resize(id, term.cols, term.rows)
    })
    ro.observe(el)
    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      input.dispose()
      offData()
      offExit()
      if (id) void window.vesper.terminal.kill(id)
      term.dispose()
    }
  }, [cwd])

  return (
    <div className="terminal-panel" data-testid="terminal">
      <div ref={host} className="terminal-host" />
      {status && <div className="terminal-status muted small">{status}</div>}
    </div>
  )
}
