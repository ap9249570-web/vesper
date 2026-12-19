import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import type { Codex, Thread, ThreadOptions } from '@openai/codex-sdk'
import type { AgentConfig, AgentEvent, CodexInfo, UsageLimits } from '@shared/agent'
import type { AgentSession, ProviderSessionOptions } from '../types'
import { appServerCall } from './app-server'
import { codexBinaryPath } from './binary'
import { CodexMapper } from './mapper'
import { codexWindows, type CodexRateLimits } from '../limits'

type CodexSdk = typeof import('@openai/codex-sdk')
let sdkPromise: Promise<CodexSdk> | null = null
// ESM-only package, loaded lazily from the CommonJS main bundle.
const loadSdk = (): Promise<CodexSdk> => (sdkPromise ??= import('@openai/codex-sdk'))

const PLAN: Record<string, string> = {
  free: 'Free',
  go: 'Go',
  plus: 'Plus',
  pro: 'Pro',
  prolite: 'Pro Lite',
  promax: 'Pro Max',
  team: 'Team',
  business: 'Business',
  enterprise: 'Enterprise',
  edu: 'Edu'
}

/**
 * Codex runs non-interactively: it cannot stop and ask for permission mid-turn through the SDK.
 * So every Codex session runs in its own sandbox: it may only write inside the project folder, without network.
 */
class CodexSession implements AgentSession {
  private codex: Codex | null = null
  private thread: Thread | null = null
  private abort: AbortController | null = null
  private chain: Promise<void> = Promise.resolve()
  private readonly mapper = new CodexMapper()
  private closed = false

  constructor(private readonly opts: ProviderSessionOptions) {
    this.emit({ type: 'session', sessionId: '', model: opts.config.model ?? 'Codex', permissionMode: 'sandbox', cwd: opts.cwd, agentVersion: 'codex' })
    void codexInfo(opts.env).then((i) => i.account && this.emit({ type: 'account', label: i.account }), () => undefined)
  }

  private emit(event: AgentEvent): void {
    if (!this.closed) this.opts.emit(event)
  }

  private threadOptions(): ThreadOptions {
    return {
      workingDirectory: this.opts.cwd,
      skipGitRepoCheck: true,
      sandboxMode: 'workspace-write',
      approvalPolicy: 'never',
      ...(this.opts.config.model ? { model: this.opts.config.model } : {}),
      ...(this.opts.config.effort ? { modelReasoningEffort: this.opts.config.effort as ThreadOptions['modelReasoningEffort'] } : {})
    }
  }

  private async getThread(): Promise<Thread> {
    if (this.thread) return this.thread
    const { Codex } = await loadSdk()
    this.codex ??= new Codex({ codexPathOverride: codexBinaryPath(), env: this.opts.env as Record<string, string> })
    this.thread = this.codex.startThread(this.threadOptions())
    return this.thread
  }

  send(text: string): void {
    this.emit({ type: 'user', id: randomUUID(), text })
    this.emit({ type: 'status', state: 'running' })
    this.chain = this.chain.then(() => this.turn(text))
  }

  private async turn(text: string): Promise<void> {
    if (this.closed) return
    const abort = new AbortController()
    this.abort = abort
    this.mapper.beginTurn()
    try {
      const thread = await this.getThread()
      const { events } = await thread.runStreamed(text, { signal: abort.signal })
      for await (const e of events) {
        if (e.type === 'thread.started') this.emit({ type: 'session', sessionId: e.thread_id, model: this.opts.config.model ?? 'Codex', permissionMode: 'sandbox', cwd: this.opts.cwd, agentVersion: 'codex' })
        for (const ev of this.mapper.map(e)) this.emit(ev)
      }
      this.emit({ type: 'status', state: 'idle' })
    } catch (err) {
      if (abort.signal.aborted) this.emit({ type: 'status', state: 'stopped' })
      else {
        this.emit({ type: 'error', message: describe(err) })
        this.emit({ type: 'status', state: 'idle' })
      }
    } finally {
      if (this.abort === abort) this.abort = null
    }
  }

  async interrupt(): Promise<void> {
    this.abort?.abort()
  }

  respondPermission(): boolean {
    return false // Codex sessions never ask: they run in the sandbox above.
  }

  async configure(config: AgentConfig): Promise<void> {
    this.opts.config = { ...this.opts.config, ...config }
    // Thread options are fixed per thread object; resuming the same thread with new options switches model/effort.
    if (this.codex && this.thread?.id) this.thread = this.codex.resumeThread(this.thread.id, this.threadOptions())
    else this.thread = null
  }

  close(): void {
    if (this.closed) return
    this.abort?.abort()
    this.emit({ type: 'status', state: 'closed' })
    this.closed = true
  }
}

function describe(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err)
  if (/not logged in|401|unauthorized|login/i.test(text)) return 'Codex: нет входа. Нажми «Войти в ChatGPT» в списке моделей или выполни `codex login`.'
  return `Codex: ${text}`
}

export function startCodexSession(opts: ProviderSessionOptions): AgentSession {
  return new CodexSession(opts)
}

/** Models and the signed-in account, as Codex itself reports them (app-server: model/list, account/read). */
export async function codexInfo(env: NodeJS.ProcessEnv): Promise<CodexInfo> {
  type ModelList = { data: { id: string; displayName: string; description: string; hidden: boolean; isDefault: boolean; supportedReasoningEfforts: { reasoningEffort: string }[] }[] }
  type AccountRead = { account: { type: 'apiKey' } | { type: 'chatgpt'; email: string | null; planType: string } | null }
  const [models, account] = await appServerCall<[ModelList | null, AccountRead | null]>(codexBinaryPath(), env, [
    { method: 'model/list', params: {} },
    { method: 'account/read', params: { refreshToken: false } }
  ])
  const a = account?.account ?? null
  return {
    models: (models?.data ?? [])
      .filter((m) => !m.hidden)
      .map((m) => ({ value: m.id, displayName: m.displayName, description: m.description, efforts: m.supportedReasoningEfforts.map((e) => e.reasoningEffort), isDefault: m.isDefault })),
    account: !a ? null : a.type === 'apiKey' ? 'OpenAI API-ключ' : [`ChatGPT ${PLAN[a.planType] ?? a.planType}`, a.email].filter(Boolean).join(' · '),
    plan: a?.type === 'chatgpt' ? (PLAN[a.planType] ?? a.planType) : null
  }
}

export async function codexLimits(env: NodeJS.ProcessEnv): Promise<UsageLimits> {
  type AccountRead = { account: { type: 'apiKey' } | { type: 'chatgpt' } | null }
  const [account, limits] = await appServerCall<[AccountRead | null, CodexRateLimits | null]>(codexBinaryPath(), env, [
    { method: 'account/read', params: { refreshToken: false } },
    { method: 'account/rateLimits/read', params: { excludeResetCreditDetails: true } }
  ])
  const base = { provider: 'codex' as const, fetchedAt: Date.now() }
  const a = account?.account ?? null
  if (!a) return { ...base, available: false, windows: [], note: 'Нет входа в ChatGPT' }
  if (a.type === 'apiKey') return { ...base, available: false, windows: [], note: 'Лимиты подписки не применяются (вход по API-ключу)' }
  if (!limits) return { ...base, available: false, windows: [], note: 'Codex не сообщил лимиты' }
  return { ...base, available: true, windows: codexWindows(limits), note: null }
}

/** Runs Codex's own browser sign-in (`codex login`). Vesper never sees the tokens. */
export function codexLogin(env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(codexBinaryPath(), ['login'], { env, stdio: 'ignore', windowsHide: true })
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('Вход не завершён за 5 минут'))
    }, 300_000)
    child.once('error', reject)
    child.once('exit', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve()
      else reject(new Error('Вход в ChatGPT не выполнен'))
    })
  })
}
