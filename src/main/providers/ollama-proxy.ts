import { createServer, request as httpRequest, type IncomingMessage, type Server } from 'node:http'
import { request as httpsRequest } from 'node:https'

type Block = { type: string; text?: string; [k: string]: unknown }
type Message = { role: string; content: string | Block[] }
type Body = { system?: string | Block[]; messages?: Message[]; [k: string]: unknown }

const textOf = (c: string | Block[]): string =>
  typeof c === 'string' ? c : c.filter((b) => b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n\n')

const asBlocks = (c: string | Block[]): Block[] => (typeof c === 'string' ? [{ type: 'text', text: c }] : c)

/**
 * Claude Code may put hook output in a message with role "system" in the middle of the conversation.
 * Many local chat templates accept a system message only at the very start and fail with
 * "System message must be at the beginning", so those messages move into the top-level system field.
 * Neighbouring messages of the same role are then joined, as chat templates expect alternation.
 */
export function normalizeForOllama(body: Body): Body {
  if (!Array.isArray(body.messages)) return body
  const moved = body.messages.filter((m) => m.role === 'system').map((m) => textOf(m.content)).filter(Boolean)
  const rest = body.messages.filter((m) => m.role !== 'system')
  const messages: Message[] = []
  for (const m of rest) {
    const prev = messages[messages.length - 1]
    if (prev && prev.role === m.role) prev.content = [...asBlocks(prev.content), ...asBlocks(m.content)]
    else messages.push({ ...m })
  }
  if (moved.length === 0 && messages.length === rest.length) return body
  const system = [...(body.system ? asBlocks(body.system) : []), ...moved.map((text) => ({ type: 'text', text }))]
  return { ...body, system, messages }
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = []
    req.on('data', (d: Buffer) => parts.push(d))
    req.on('end', () => resolve(Buffer.concat(parts)))
    req.on('error', reject)
  })
}

let running: Promise<string> | null = null
let server: Server | null = null

/** Starts (once) a loopback proxy in front of Ollama and returns its base URL. */
export function ollamaProxy(target: string): Promise<string> {
  running ??= new Promise<string>((resolve, reject) => {
    const s = createServer((req, res) => {
      void (async () => {
        let payload = await readBody(req)
        if (req.method === 'POST' && req.url?.startsWith('/v1/messages')) {
          try {
            payload = Buffer.from(JSON.stringify(normalizeForOllama(JSON.parse(payload.toString('utf8')) as Body)))
          } catch {
            // Not JSON: pass it on untouched and let Ollama answer.
          }
        }
        const url = new URL(req.url ?? '/', target)
        const headers = { ...req.headers, host: url.host, 'content-length': String(payload.length) }
        const send = url.protocol === 'https:' ? httpsRequest : httpRequest
        const up = send(url, { method: req.method, headers }, (upRes) => {
          res.writeHead(upRes.statusCode ?? 502, upRes.headers)
          upRes.pipe(res)
        })
        up.on('error', (e) => {
          if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' })
          res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message: `Ollama недоступна: ${e.message}` } }))
        })
        req.on('close', () => {
          if (!res.writableEnded) up.destroy()
        })
        up.end(payload)
      })().catch(() => res.destroy())
    })
    s.once('error', reject)
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address()
      server = s
      resolve(`http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`)
    })
  })
  return running
}

export function stopOllamaProxy(): void {
  server?.close()
  server = null
  running = null
}
