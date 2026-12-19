import { describe, expect, it } from 'vitest'
import { numCtx, ollamaAgentEnv } from '../../src/main/providers/ollama'

describe('ollama', () => {
  it('reads num_ctx from /api/show parameters', () => {
    expect(numCtx('num_ctx                        65536\nstop "<|im_end|>"')).toBe(65536)
    expect(numCtx('stop "<|im_end|>"')).toBeNull()
    expect(numCtx(undefined)).toBeNull()
  })
  it('points every model alias the agent might use at the chosen local model', () => {
    const env = ollamaAgentEnv({ ANTHROPIC_API_KEY: 'sk-real', PATH: '/bin' }, 'my-ai:latest')
    expect(env.ANTHROPIC_API_KEY).toBe('')
    expect(env.ANTHROPIC_AUTH_TOKEN).toBe('ollama')
    expect(env.ANTHROPIC_BASE_URL).toBe('http://127.0.0.1:11434')
    for (const k of ['ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL', 'CLAUDE_CODE_SUBAGENT_MODEL']) {
      expect(env[k]).toBe('my-ai:latest')
    }
    expect(env.PATH).toBe('/bin')
  })
})

describe('normalizeForOllama', () => {
  it('moves mid-conversation system messages into the system field and joins neighbours', async () => {
    const { normalizeForOllama } = await import('../../src/main/providers/ollama-proxy')
    const out = normalizeForOllama({
      system: [{ type: 'text', text: 'base' }],
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'hi' }] },
        { role: 'system', content: [{ type: 'text', text: 'hook output' }] },
        { role: 'user', content: 'again' }
      ],
      stream: true
    })
    expect(out.system).toEqual([{ type: 'text', text: 'base' }, { type: 'text', text: 'hook output' }])
    expect(out.messages).toEqual([{ role: 'user', content: [{ type: 'text', text: 'hi' }, { type: 'text', text: 'again' }] }])
    expect(out.stream).toBe(true)
  })
  it('leaves a clean request untouched', async () => {
    const { normalizeForOllama } = await import('../../src/main/providers/ollama-proxy')
    const body = { system: 'x', messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] }
    expect(normalizeForOllama(body)).toBe(body)
  })
})

describe('ollamaProxy', () => {
  it('forwards to the target with the request rewritten', async () => {
    const { createServer } = await import('node:http')
    const { ollamaProxy, stopOllamaProxy } = await import('../../src/main/providers/ollama-proxy')
    let seen: { system?: unknown; messages?: unknown[] } = {}
    const target = createServer((req, res) => {
      let b = ''
      req.on('data', (d) => (b += d))
      req.on('end', () => {
        seen = JSON.parse(b)
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end('{"ok":true}')
      })
    })
    await new Promise<void>((r) => target.listen(0, '127.0.0.1', r))
    const port = (target.address() as { port: number }).port
    const base = await ollamaProxy(`http://127.0.0.1:${port}`)
    const res = await fetch(`${base}/v1/messages`, {
      method: 'POST',
      body: JSON.stringify({ messages: [{ role: 'user', content: 'a' }, { role: 'system', content: 'h' }] })
    })
    expect(await res.json()).toEqual({ ok: true })
    expect(seen.system).toEqual([{ type: 'text', text: 'h' }])
    expect(seen.messages).toHaveLength(1)
    stopOllamaProxy()
    target.close()
  })
})
