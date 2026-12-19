import { randomUUID } from 'node:crypto'
import type { WebContents } from 'electron'
import type { IPty } from 'node-pty'

type PtyModule = typeof import('node-pty')
let ptyModule: PtyModule | null = null
function pty(): PtyModule {
  // Loaded lazily so a broken native build only disables the terminal, not the whole app.
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy native module load
  ptyModule ??= require('node-pty') as PtyModule
  return ptyModule
}

export function defaultShell(): string {
  return process.platform === 'win32' ? 'powershell.exe' : process.env.SHELL || 'bash'
}

export class Terminals {
  private readonly terms = new Map<string, { proc: IPty; owner: WebContents }>()

  create(owner: WebContents, cwd: string, cols: number, rows: number): string {
    const id = randomUUID()
    const proc = pty().spawn(defaultShell(), [], {
      name: 'xterm-256color',
      cwd,
      cols,
      rows,
      env: process.env as Record<string, string>
    })
    proc.onData((data) => !owner.isDestroyed() && owner.send('terminal:data', { id, data }))
    proc.onExit(({ exitCode }) => {
      this.terms.delete(id)
      if (!owner.isDestroyed()) owner.send('terminal:exit', { id, exitCode })
    })
    this.terms.set(id, { proc, owner })
    owner.once('destroyed', () => this.kill(id))
    return id
  }

  write(id: string, data: string): void {
    this.terms.get(id)?.proc.write(data)
  }

  resize(id: string, cols: number, rows: number): void {
    this.terms.get(id)?.proc.resize(Math.max(cols, 2), Math.max(rows, 1))
  }

  kill(id: string): void {
    const t = this.terms.get(id)
    if (!t) return
    this.terms.delete(id)
    try {
      t.proc.kill()
    } catch {
      /* already exited */
    }
  }

  killAll(): void {
    for (const id of [...this.terms.keys()]) this.kill(id)
  }
}
