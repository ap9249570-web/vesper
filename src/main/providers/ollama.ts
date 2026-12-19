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
      const show = await json<{ capabilities?: string[]; parameters?: string }>('/api/show', { method: 'POST', body: JSON.stringify({ model: m.name }) }).catch(() => null)
      return {
        name: m.name,
        sizeBytes: m.size,
        parameters: m.details?.parameter_size ?? null,
        quantization: m.details?.quantization_level ?? null,
        family: m.details?.family ?? null,
        tools: show?.capabilities ? show.capabilities.includes('tools') : null,
        contextSet: numCtx(show?.parameters)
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

/** Reads `num_ctx 65536` from the parameters text that /api/show returns. */
export function numCtx(parameters: string | undefined): number | null {
  const m = parameters?.match(/^\s*num_ctx\s+(\d+)/m)
  return m ? Number(m[1]) : null
}

/** Loads the model (an empty prompt only loads it) and returns context_length from /api/ps. */
async function loadedContext(model: string): Promise<number | null> {
  try {
    await json('/api/generate', { method: 'POST', body: JSON.stringify({ model, prompt: '', keep_alive: '10m' }), signal: AbortSignal.timeout(120_000) })
    const ps = await json<{ models: { name: string; model?: string; context_length?: number }[] }>('/api/ps')
    const m = ps.models.find((x) => x.name === model || x.model === model || x.name === `${model}:latest`)
    return typeof m?.context_length === 'number' ? m.context_length : null
  } catch {
    return null
  }
}

/** Fails early, in plain words, when the chosen model is not on this computer or Ollama is off. */
export async function ensureOllamaModel(model: string | undefined): Promise<{ contextTokens: number | null }> {
  if (!model) throw new Error('Выбери локальную модель во вкладке «Локальные».')
  let names: string[]
  try {
    names = (await json<{ models: { name: string }[] }>('/api/tags', { signal: AbortSignal.timeout(3_000) })).models.map((m) => m.name)
  } catch {
    throw new Error('Ollama не запущена. Открой Ollama из меню «Пуск» и попробуй снова.')
  }
  const want = model.includes(':') ? model : `${model}:latest`
  if (!names.includes(model) && !names.includes(want)) {
    throw new Error(`Модель ${model} не скачана в Ollama. Скачай её во вкладке «Локальные» или выбери другую.`)
  }
  const show = await json<{ parameters?: string }>('/api/show', { method: 'POST', body: JSON.stringify({ model }) }).catch(() => null)
  // No num_ctx in the model: the server default applies. Load the model and read the real size.
  const contextTokens = numCtx(show?.parameters) ?? (await loadedContext(model))
  if (contextTokens !== null && contextTokens < 32768) {
    throw new Error(`У модели ${model} контекст ${contextTokens} токенов, а запрос агента занимает около 18 тысяч. Нужна модель с контекстом от 32k, лучше от 64k.`)
  }
  return { contextTokens }
}

/**
 * Claude Code pointed at Ollama's Anthropic-compatible API, as Ollama's own Claude Code guide describes.
 * Every model alias the agent may use on its own (background tasks, subagents) maps to the chosen local
 * model, because Ollama has no Claude models and no /v1/models list to check names against.
 */
export function ollamaAgentEnv(
  env: Record<string, string | undefined>,
  model: string,
  opts: { baseUrl?: string; contextTokens?: number | null } = {}
): Record<string, string | undefined> {
  return {
    ...env,
    ANTHROPIC_BASE_URL: opts.baseUrl ?? ollamaBase(env as NodeJS.ProcessEnv),
    // The agent otherwise assumes a huge window for a model name it does not know.
    ...(opts.contextTokens ? { CLAUDE_CODE_MAX_CONTEXT_TOKENS: String(opts.contextTokens) } : {}),
    ANTHROPIC_AUTH_TOKEN: 'ollama',
    ANTHROPIC_API_KEY: '',
    ANTHROPIC_DEFAULT_OPUS_MODEL: model,
    ANTHROPIC_DEFAULT_SONNET_MODEL: model,
    ANTHROPIC_DEFAULT_HAIKU_MODEL: model,
    ANTHROPIC_SMALL_FAST_MODEL: model,
    CLAUDE_CODE_SUBAGENT_MODEL: model,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1'
  }
}
