import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type {
  CanUseTool,
  PermissionResult,
  PermissionUpdate,
  Query,
  SDKUserMessage
} from '@anthropic-ai/claude-agent-sdk'
import type { AgentConfig, AgentEvent, AgentInspection, PermissionDecision, SessionSummary, UsageLimits } from '@shared/agent'
import type { McpServerInfo } from '@shared/mcp'
import type { AgentProvider, AgentSession, ProviderSessionOptions } from '../types'
import { InputQueue } from './input-queue'
import { claudeWindows, type ClaudeUsage } from '../limits'
import { mapStoredMessage, StreamMapper } from './mapper'

type Sdk = typeof import('@anthropic-ai/claude-agent-sdk')

// The SDK is ESM-only; load it lazily from the CommonJS main bundle.
let sdkPromise: Promise<Sdk> | null = null
function loadSdk(): Promise<Sdk> {
  sdkPromise ??= import('@anthropic-ai/claude-agent-sdk')
  return sdkPromise
}

/**
 * In a packaged app the SDK's native binary is unpacked next to app.asar (see electron-builder.yml),
 * because a binary inside the asar archive cannot be spawned. In dev the SDK finds it itself.
 */
/** The Claude Code binary that ships with the SDK, for running its CLI (plugins). Same version as the agent. */
export function claudeBinaryPath(): string {
  const packaged = packagedBinaryPath()
  if (packaged) return packaged
  const file = process.platform === 'win32' ? 'claude.exe' : 'claude'
  const candidate = join(app.getAppPath(), 'node_modules', '@anthropic-ai', `claude-agent-sdk-${process.platform}-${process.arch}`, file)
  if (!existsSync(candidate)) throw new Error('Не найден исполняемый файл Claude Code из SDK. Переустанови зависимости (npm ci).')
  return candidate
}

function packagedBinaryPath(): string | undefined {
  if (!app.isPackaged) return undefined
  const file = process.platform === 'win32' ? 'claude.exe' : 'claude'
  const candidate = join(
    process.resourcesPath,
    'app.asar.unpacked',
    'node_modules',
    '@anthropic-ai',
    `claude-agent-sdk-${process.platform}-${process.arch}`,
    file
  )
  return existsSync(candidate) ? candidate : undefined
}

function accountLabel(a: { apiKeySource?: string; subscriptionType?: string; email?: string }): string {
  return a.apiKeySource
    ? `API-ключ (${a.apiKeySource})`
    : [a.subscriptionType && (/^claude/i.test(a.subscriptionType) ? a.subscriptionType : `Claude ${a.subscriptionType}`), a.email].filter(Boolean).join(' · ')
}

const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
type ClaudeEffort = (typeof CLAUDE_EFFORTS)[number]
/** Only the effort names Claude Code knows; anything else falls back to the model's default. */
const claudeEffort = (e: string | undefined): ClaudeEffort | undefined => (CLAUDE_EFFORTS as readonly string[]).includes(e ?? '') ? (e as ClaudeEffort) : undefined

interface PendingPermission {
  resolve: (r: PermissionResult) => void
  suggestions: PermissionUpdate[] | undefined
  toolUseID: string
}

class ClaudeCodeSession implements AgentSession {
  private readonly input = new InputQueue<SDKUserMessage>()
  private readonly pending = new Map<string, PendingPermission>()
  private readonly mapper = new StreamMapper()
  private query: Query | null = null
  private closed = false

  constructor(private readonly opts: ProviderSessionOptions) {
    void this.run()
  }

  async configure(config: AgentConfig): Promise<void> {
    this.opts.config = { ...this.opts.config, ...config }
    const q = this.query
    if (!q) return // not started yet: the options above pick up the new values
    if (config.model !== undefined) await q.setModel(config.model || undefined)
    const effort = claudeEffort(config.effort)
    if (effort) await q.applyFlagSettings({ effortLevel: effort })
  }

  private emit(event: AgentEvent): void {
    if (!this.closed) this.opts.emit(event)
  }

  private canUseTool: CanUseTool = (toolName, input, options) =>
    new Promise<PermissionResult>((resolve) => {
      const requestId = randomUUID()
      this.pending.set(requestId, { resolve, suggestions: options.suggestions, toolUseID: options.toolUseID })
      options.signal.addEventListener('abort', () => {
        if (this.pending.delete(requestId)) {
          resolve({ behavior: 'deny', message: 'Запрос отменён', toolUseID: options.toolUseID })
          this.emit({ type: 'permission_resolved', requestId, decision: 'deny' })
        }
      })
      this.emit({
        type: 'permission_request',
        requestId,
        toolName,
        input,
        title: options.title ?? null,
        description: options.description ?? null,
        reason: options.decisionReason ?? null,
        canAlwaysAllow: Boolean(options.suggestions?.length) && !options.suppressAlwaysAllowRule
      })
    })

  private async run(): Promise<void> {
    try {
      const sdk = await loadSdk()
      const q = sdk.query({
        prompt: this.input,
        options: {
          cwd: this.opts.cwd,
          ...(this.opts.config.model ? { model: this.opts.config.model } : {}),
          ...(claudeEffort(this.opts.config.effort) ? { effort: claudeEffort(this.opts.config.effort) } : {}),
          resume: this.opts.resumeId,
          env: this.opts.env,
          includePartialMessages: true,
          enableFileCheckpointing: true,
          permissionMode: 'default',
          canUseTool: this.canUseTool,
          systemPrompt: { type: 'preset', preset: 'claude_code' },
          pathToClaudeCodeExecutable: packagedBinaryPath(),
          stderr: (line: string) => console.error('[claude-code]', line)
        }
      })
      this.query = q
      this.loadAccount(q)
      for await (const msg of q) {
        for (const event of this.mapper.map(msg as never)) this.emit(event)
        if (msg.type === 'result') this.emit({ type: 'status', state: 'idle' })
      }
    } catch (err) {
      if (!this.closed) this.emit({ type: 'error', message: err instanceof Error ? err.message : String(err) })
    } finally {
      this.emit({ type: 'status', state: 'closed' })
    }
  }

  private loadAccount(q: Query): void {
    q.accountInfo()
      .then((a) => {
        const label = accountLabel(a)
        if (label) this.emit({ type: 'account', label })
      })
      .catch(() => {
        /* account info is informational; auth errors surface through the stream */
      })
  }

  send(text: string): void {
    const id = randomUUID()
    this.emit({ type: 'user', id, text })
    this.emit({ type: 'status', state: 'running' })
    this.input.push({
      type: 'user',
      message: { role: 'user', content: text },
      parent_tool_use_id: null
    })
  }

  async interrupt(): Promise<void> {
    for (const [id, p] of this.pending) {
      p.resolve({ behavior: 'deny', message: 'Остановлено пользователем', interrupt: true, toolUseID: p.toolUseID })
      this.emit({ type: 'permission_resolved', requestId: id, decision: 'deny' })
    }
    this.pending.clear()
    await this.query?.interrupt()
    this.emit({ type: 'status', state: 'stopped' })
  }

  respondPermission(requestId: string, decision: PermissionDecision): boolean {
    const p = this.pending.get(requestId)
    if (!p) return false
    this.pending.delete(requestId)
    if (decision === 'deny') {
      p.resolve({ behavior: 'deny', message: 'Пользователь отклонил это действие', toolUseID: p.toolUseID })
    } else {
      p.resolve({
        behavior: 'allow',
        toolUseID: p.toolUseID,
        updatedPermissions: decision === 'allow_always' ? p.suggestions : undefined
      })
    }
    this.emit({ type: 'permission_resolved', requestId, decision })
    return true
  }

  close(): void {
    if (this.closed) return
    for (const p of this.pending.values()) p.resolve({ behavior: 'deny', message: 'Сессия закрыта', toolUseID: p.toolUseID })
    this.pending.clear()
    this.input.close()
    this.query?.close()
    this.closed = true
  }
}

export class ClaudeCodeProvider implements AgentProvider {
  readonly id = 'claude-code'
  readonly displayName = 'Claude Code'

  start(options: ProviderSessionOptions): AgentSession {
    return new ClaudeCodeSession(options)
  }

  async listSessions(cwd: string): Promise<SessionSummary[]> {
    const sdk = await loadSdk()
    const sessions = await sdk.listSessions({ dir: cwd, limit: 50 })
    return sessions.map((s) => ({
      id: s.sessionId,
      title: s.customTitle || s.summary || s.firstPrompt || 'Без названия',
      lastModified: s.lastModified,
      gitBranch: s.gitBranch ?? null
    }))
  }

  async deleteSessions(cwd: string, ids: string[]): Promise<number> {
    const sdk = await loadSdk()
    let n = 0
    for (const id of ids) {
      try {
        await sdk.deleteSession(id, { dir: cwd })
        n++
      } catch {
        // Already gone or in use: the list is re-read afterwards, so the user sees what is left.
      }
    }
    return n
  }

  async inspect(cwd: string, env: Record<string, string | undefined>): Promise<AgentInspection> {
    const sdk = await loadSdk()
    // Start the agent without a prompt: initialization lists what it loaded, and no model call is made.
    const input = new InputQueue<SDKUserMessage>()
    const q = sdk.query({ prompt: input, options: { cwd, env, pathToClaudeCodeExecutable: packagedBinaryPath() } })
    try {
      const [init, settings] = await Promise.all([
        q.initializationResult(),
        sdk.resolveSettings({ cwd }).catch(() => null)
      ])
      const enabled = settings?.effective.enabledPlugins ?? {}
      return {
        commands: init.commands
          .filter((c) => !c.builtin)
          .map((c) => ({ name: c.name, description: c.description, argumentHint: c.argumentHint })),
        agents: init.agents.map((a) => ({ name: a.name, description: a.description })),
        plugins: Object.entries(enabled).map(([id, v]) => ({ id, enabled: v !== false })),
        models: init.models.map((m) => ({
          value: m.value,
          displayName: m.displayName,
          description: m.description,
          efforts: m.supportsEffort ? (m.supportedEffortLevels ?? []) : []
        })),
        account: accountLabel(init.account) || null
      }
    } finally {
      input.close()
      q.close()
    }
  }

  /**
   * Reads the plan's usage windows the same way `/usage` does. The SDK marks this call experimental,
   * so a missing method or a changed answer shows "no data" instead of numbers we made up.
   */
  async limits(cwd: string, env: Record<string, string | undefined>): Promise<UsageLimits> {
    const sdk = await loadSdk()
    const input = new InputQueue<SDKUserMessage>()
    const q = sdk.query({ prompt: input, options: { cwd, env, pathToClaudeCodeExecutable: packagedBinaryPath() } })
    const base = { provider: 'claude-code' as const, fetchedAt: Date.now() }
    try {
      await q.initializationResult()
      const read = (q as unknown as { usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET?: (o: { skipBehaviors: boolean }) => Promise<ClaudeUsage> })
        .usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET
      if (typeof read !== 'function') return { ...base, available: false, windows: [], note: 'Эта версия агента не сообщает лимиты' }
      const u = await read.call(q, { skipBehaviors: true })
      if (!u.rate_limits_available || !u.rate_limits) {
        return { ...base, available: false, windows: [], note: 'Лимиты подписки не применяются (вход по API-ключу)' }
      }
      return { ...base, available: true, windows: claudeWindows(u.rate_limits), note: null }
    } finally {
      input.close()
      q.close()
    }
  }

  /** Starts the agent without a prompt and reads the real connection state of every MCP server it would use. */
  async mcpStatus(cwd: string, env: Record<string, string | undefined>): Promise<McpServerInfo[]> {
    const sdk = await loadSdk()
    const input = new InputQueue<SDKUserMessage>()
    const q = sdk.query({ prompt: input, options: { cwd, env, pathToClaudeCodeExecutable: packagedBinaryPath() } })
    try {
      await q.initializationResult()
      let list = await q.mcpServerStatus()
      // Servers connect in the background; give slow ones (npx downloads) a little time.
      for (let i = 0; i < 40 && list.some((s) => s.status === 'pending'); i++) {
        await new Promise((r) => setTimeout(r, 500))
        list = await q.mcpServerStatus()
      }
      return list.map((s) => {
        const cfg = (s.config ?? {}) as { url?: string; command?: string; args?: string[] }
        return {
          name: s.name,
          status: s.status,
          scope: s.scope ?? null,
          source: s.source ?? null,
          error: s.error ?? null,
          target: cfg.url ?? [cfg.command, ...(cfg.args ?? [])].filter(Boolean).join(' '),
          tools: (s.tools ?? []).map((t) => ({ name: t.name, description: t.description ?? '' }))
        }
      })
    } finally {
      input.close()
      q.close()
    }
  }

  async loadHistory(cwd: string, sessionId: string): Promise<AgentEvent[]> {
    const sdk = await loadSdk()
    const messages = await sdk.getSessionMessages(sessionId, { dir: cwd })
    return messages.flatMap((m) => mapStoredMessage(m as never))
  }
}

