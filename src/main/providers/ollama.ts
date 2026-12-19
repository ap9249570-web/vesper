import type { OllamaModel, OllamaStatus } from '@shared/agent'

/** Talks to the local Ollama server over its documented HTTP API. */
export function ollamaBase(env: NodeJS.ProcessEnv = process.env): string {
  const host = env.OLLAMA_HOST?.trim()
  if (!host) return 'http://127.0.0.1:11434'
  return /^https?:\/\//.test(host) ? host.replace(/\/$/, '') : `http://${host}`
}

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${ollamaBase()}${path}`, { ...init, signal: init?.signal ?? AbortSignal.timeout(10_000) })
  if (!res.ok) throw new Error(`Ollama: ${res.status} ${await res.text().catch(() => '')}`.trim())
  return (await res.json()) as T
}

export async function ollamaStatus(): Promise<OllamaStatus> {
  let version: string
  try {
    version = (await json<{ version: string }>('/api/version', { signal: AbortSignal.timeout(2_000) })).version
  } catch {
    return { running: false, version: null, models: [] }
  }
  const tags = await json<{ models: { name: string; size: number; details?: { parameter_size?: string; quantization_level?: string; family?: string } }[] }>('/api/tags')
  const models: OllamaModel[] = await Promise.all(
    tags.models.map(async (m) => {
      // The agent needs tool calling; Ollama reports it per model.
      const show = await json<{ capabilities?: string[] }>('/api/show', { method: 'POST', body: JSON.stringify({ model: m.name }) }).catch(() => null)
      return {
        name: m.name,
        sizeBytes: m.size,
        parameters: m.details?.parameter_size ?? null,
        quantization: m.details?.quantization_level ?? null,
        family: m.details?.family ?? null,
        tools: show?.capabilities ? show.capabilities.includes('tools') : null
      }
    })
  )
  return { running: true, version, models }
}

/** Streams a model download; onProgress gets 0..1 when Ollama reports sizes. */
export async function ollamaPull(name: string, onProgress: (status: string, fraction: number | null) => void, signal?: AbortSignal): Promise<void> {
  const res = await fetch(`${ollamaBase()}/api/pull`, { method: 'POST', body: JSON.stringify({ model: name, stream: true }), signal })
  if (!res.ok || !res.body) throw new Error(`Ollama: ${res.status} ${await res.text().catch(() => '')}`.trim())
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (!line) continue
      const msg = JSON.parse(line) as { status?: string; total?: number; completed?: number; error?: string }
      if (msg.error) throw new Error(`Ollama: ${msg.error}`)
      onProgress(msg.status ?? '', msg.total ? (msg.completed ?? 0) / msg.total : null)
    }
  }
}

export async function ollamaDelete(name: string): Promise<void> {
  const res = await fetch(`${ollamaBase()}/api/delete`, { method: 'DELETE', body: JSON.stringify({ model: name }), signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error(`Ollama: ${res.status} ${await res.text().catch(() => '')}`.trim())
}

/** Claude Code pointed at Ollama's Anthropic-compatible API, as Ollama's own Claude Code guide describes. */
export function ollamaAgentEnv(env: Record<string, string | undefined>): Record<string, string | undefined> {
  return { ...env, ANTHROPIC_BASE_URL: ollamaBase(env as NodeJS.ProcessEnv), ANTHROPIC_AUTH_TOKEN: 'ollama', ANTHROPIC_API_KEY: '' }
}
