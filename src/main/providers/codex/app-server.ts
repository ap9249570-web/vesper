import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

/**
 * A short-lived JSON-RPC client for `codex app-server` (stdio), used only to read the model list and the
 * signed-in account. Codex itself reports both; nothing here reads Codex's credential files.
 */
export async function appServerCall<T extends unknown[]>(
  binary: string,
  env: NodeJS.ProcessEnv,
  requests: { method: string; params: unknown }[],
  timeoutMs = 20_000
): Promise<T> {
  const child = spawn(binary, ['app-server'], { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  const results = new Map<number, unknown>()
  let stderr = ''
  child.stderr.on('data', (d: Buffer) => {
    stderr = (stderr + d.toString()).slice(-2000)
  })
  const send = (msg: object): void => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`)
  }
  try {
    return await new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Codex не ответил вовремя')), timeoutMs)
      child.once('error', (e) => {
        clearTimeout(timer)
        reject(e)
      })
      child.once('exit', (code) => {
        clearTimeout(timer)
        reject(new Error(`Codex завершился (код ${code ?? '?'})${stderr.trim() ? `: ${stderr.trim().split('\n').pop()}` : ''}`))
      })
      createInterface({ input: child.stdout }).on('line', (line) => {
        let msg: { id?: number; result?: unknown; error?: { message?: string } }
        try {
          msg = JSON.parse(line)
        } catch {
          return
        }
        if (typeof msg.id !== 'number') return
        if (msg.id === 0) {
          // initialized: now ask the real questions
          send({ method: 'initialized', params: {} })
          requests.forEach((r, i) => send({ id: i + 1, method: r.method, params: r.params }))
          return
        }
        results.set(msg.id, msg.error ? null : msg.result)
        if (results.size === requests.length) {
          clearTimeout(timer)
          resolve(requests.map((_, i) => results.get(i + 1)) as T)
        }
      })
      send({ id: 0, method: 'initialize', params: { clientInfo: { name: 'vesper', version: '0.1.0' } } })
    })
  } finally {
    child.kill()
  }
}
