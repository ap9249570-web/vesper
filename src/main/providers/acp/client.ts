import { spawn, type ChildProcess } from 'node:child_process'
import { createInterface } from 'node:readline'

type Handler = (params: unknown) => unknown

/**
 * Minimal Agent Client Protocol client: JSON-RPC 2.0 over newline-delimited stdio.
 * Requests from the agent (permission prompts) go to `onRequest`; notifications (session updates) to `onNotify`.
 */
export class AcpConnection {
  private readonly child: ChildProcess
  private nextId = 1
  private readonly pending = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>()
  private stderr = ''
  closed = false

  constructor(
    command: string,
    args: string[],
    env: NodeJS.ProcessEnv,
    cwd: string,
    private readonly onNotify: (method: string, params: unknown) => void,
    private readonly onRequest: (method: string, params: unknown) => Promise<unknown>
  ) {
    this.child = spawn(command, args, { env, cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    this.child.stderr!.on('data', (d: Buffer) => {
      this.stderr = (this.stderr + d.toString()).slice(-4000)
    })
    this.child.once('exit', (code) => {
      this.closed = true
      const err = new Error(`Агент завершился (код ${code ?? '?'})${this.lastError()}`)
      for (const p of this.pending.values()) p.reject(err)
      this.pending.clear()
    })
    this.child.once('error', (e) => {
      for (const p of this.pending.values()) p.reject(e)
      this.pending.clear()
    })
    createInterface({ input: this.child.stdout! }).on('line', (line) => this.onLine(line))
  }

  private lastError(): string {
    const line = this.stderr.trim().split('\n').filter(Boolean).pop()
    return line ? `: ${line.slice(0, 300)}` : ''
  }

  private write(msg: object): void {
    if (!this.closed) this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`)
  }

  private onLine(line: string): void {
    let msg: { id?: number | string; method?: string; params?: unknown; result?: unknown; error?: { message?: string } }
    try {
      msg = JSON.parse(line)
    } catch {
      return
    }
    if (msg.method && msg.id !== undefined) {
      const id = msg.id
      this.onRequest(msg.method, msg.params).then(
        (result) => this.write({ id, result }),
        (e: unknown) => this.write({ id, error: { code: -32603, message: e instanceof Error ? e.message : String(e) } })
      )
    } else if (msg.method) {
      this.onNotify(msg.method, msg.params)
    } else if (typeof msg.id === 'number') {
      const p = this.pending.get(msg.id)
      if (!p) return
      this.pending.delete(msg.id)
      if (msg.error) p.reject(new Error(msg.error.message ?? 'Ошибка агента'))
      else p.resolve(msg.result)
    }
  }

  request<T>(method: string, params: unknown): Promise<T> {
    const id = this.nextId++
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
      this.write({ id, method, params })
    })
  }

  notify(method: string, params: unknown): void {
    this.write({ method, params })
  }

  kill(): void {
    this.closed = true
    this.child.kill()
  }
}

export type { Handler }
