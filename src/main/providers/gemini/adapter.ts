import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from 'electron'
import type { AgentConfig, AgentEvent, GeminiInfo, PermissionDecision } from '@shared/agent'
import type { AgentSession, ProviderSessionOptions } from '../types'
import { AcpConnection } from '../acp/client'

/** Gemini CLI's bundled script, run by Electron's own Node (ELECTRON_RUN_AS_NODE), in ACP mode. */
function geminiCommand(env: NodeJS.ProcessEnv): { command: string; args: string[]; env: NodeJS.ProcessEnv } {
  const base = app.isPackaged ? join(process.resourcesPath, 'app.asar.unpacked') : app.getAppPath()
  const script = join(base, 'node_modules', '@google', 'gemini-cli', 'bundle', 'gemini.js')
  if (!existsSync(script)) throw new Error('Не найден Gemini CLI. Переустанови зависимости (npm ci).')
  return { command: process.execPath, args: [script, '--acp'], env: { ...env, ELECTRON_RUN_AS_NODE: '1' } }
}

const PROTOCOL = { protocolVersion: 1, clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false } }

interface AcpModels {
  availableModels?: { modelId: string; name?: string; description?: string | null }[]
  currentModelId?: string
}

type ToolKind = 'read' | 'edit' | 'delete' | 'move' | 'search' | 'execute' | 'think' | 'fetch' | 'other'
const TOOL_NAME: Record<ToolKind, string> = { read: 'Read', edit: 'Edit', delete: 'Delete', move: 'Move', search: 'Grep', execute: 'Bash', think: 'Think', fetch: 'WebFetch', other: 'Tool' }

interface PermissionOption {
  optionId: string
  name: string
  kind: 'allow_once' | 'allow_always' | 'reject_once' | 'reject_always'
}

function authHint(text: string): string {
  return /api key|auth|login|credential/i.test(text) ? 'Gemini: нет входа. Нажми «Войти через Google» во вкладке Gemini.' : `Gemini: ${text}`
}

/** A Gemini CLI session over ACP. Permission prompts come back to Vesper like Claude's. */
class GeminiSession implements AgentSession {
  private conn: AcpConnection | null = null
  private sessionId: string | null = null
  private ready: Promise<void> | null = null
  private chain: Promise<void> = Promise.resolve()
  private readonly permissions = new Map<string, { resolve(v: unknown): void; options: PermissionOption[] }>()
  private messageId = randomUUID()
  private text = ''
  private closed = false
  private turnStart = 0

  constructor(private readonly opts: ProviderSessionOptions) {}

  private emit(e: AgentEvent): void {
    if (!this.closed) this.opts.emit(e)
  }

  private start(): Promise<void> {
    this.ready ??= (async () => {
      const cmd = geminiCommand(this.opts.env as NodeJS.ProcessEnv)
      this.conn = new AcpConnection(cmd.command, cmd.args, cmd.env, this.opts.cwd, (m, p) => this.onNotify(m, p), (m, p) => this.onRequest(m, p))
      const init = await this.conn.request<{ agentInfo?: { version?: string } }>('initialize', PROTOCOL)
      const s = await this.conn.request<{ sessionId: string; models?: AcpModels }>('session/new', { cwd: this.opts.cwd, mcpServers: [] })
      this.sessionId = s.sessionId
      if (this.opts.config.model && this.opts.config.model !== s.models?.currentModelId) await this.setModel(this.opts.config.model)
      this.emit({ type: 'session', sessionId: s.sessionId, model: this.opts.config.model || s.models?.currentModelId || 'Gemini', permissionMode: 'default', cwd: this.opts.cwd, agentVersion: `gemini-cli ${init.agentInfo?.version ?? ''}`.trim() })
    })()
    return this.ready
  }

  private async setModel(modelId: string): Promise<void> {
    if (!this.conn || !this.sessionId) return
    await this.conn.request('session/set_model', { sessionId: this.sessionId, modelId })
  }

  private flushText(): void {
    if (this.text.trim()) this.emit({ type: 'text', messageId: this.messageId, index: 0, text: this.text })
    this.text = ''
    this.messageId = randomUUID()
  }

  private onNotify(method: string, params: unknown): void {
    if (method !== 'session/update') return
    const u = (params as { update: Record<string, unknown> }).update
    switch (u.sessionUpdate) {
      case 'agent_message_chunk': {
        const c = u.content as { type: string; text?: string }
        if (c.type === 'text' && c.text) {
          this.emit({ type: 'text_delta', messageId: this.messageId, index: 0, text: c.text })
          this.text += c.text
        }
        break
      }
      case 'tool_call': {
        this.flushText()
        const kind = (u.kind as ToolKind) ?? 'other'
        const input = (u.rawInput as Record<string, unknown>) ?? { title: u.title }
        this.emit({ type: 'tool_use', id: String(u.toolCallId), name: TOOL_NAME[kind] ?? String(u.title ?? 'Tool'), input: { ...input, title: u.title }, parentId: null })
        break
      }
      case 'tool_call_update': {
        if (u.status !== 'completed' && u.status !== 'failed') break
        const content = Array.isArray(u.content)
          ? (u.content as { type: string; content?: { type: string; text?: string } }[]).map((c) => c.content?.text ?? '').filter(Boolean).join('\n')
          : ''
        this.emit({ type: 'tool_result', toolUseId: String(u.toolCallId), content: content.slice(0, 20_000), isError: u.status === 'failed' })
        break
      }
    }
  }

  private async onRequest(method: string, params: unknown): Promise<unknown> {
    if (method !== 'session/request_permission') throw new Error(`Не поддерживается: ${method}`)
    const p = params as { toolCall: { toolCallId: string; title?: string; kind?: ToolKind; rawInput?: Record<string, unknown> }; options: PermissionOption[] }
    const requestId = randomUUID()
    return new Promise((resolve) => {
      this.permissions.set(requestId, { resolve, options: p.options })
      this.emit({
        type: 'permission_request',
        requestId,
        toolName: TOOL_NAME[p.toolCall.kind ?? 'other'] ?? 'Tool',
        input: p.toolCall.rawInput ?? {},
        title: p.toolCall.title ?? null,
        description: null,
        reason: null,
        canAlwaysAllow: p.options.some((o) => o.kind === 'allow_always')
      })
    })
  }

  respondPermission(requestId: string, decision: PermissionDecision): boolean {
    const p = this.permissions.get(requestId)
    if (!p) return false
    this.permissions.delete(requestId)
    const want = decision === 'allow' ? 'allow_once' : decision === 'allow_always' ? 'allow_always' : 'reject_once'
    const option = p.options.find((o) => o.kind === want) ?? p.options.find((o) => o.kind.startsWith(decision === 'deny' ? 'reject' : 'allow'))
    p.resolve(option ? { outcome: { outcome: 'selected', optionId: option.optionId } } : { outcome: { outcome: 'cancelled' } })
    this.emit({ type: 'permission_resolved', requestId, decision })
    return true
  }

  send(text: string): void {
    this.emit({ type: 'user', id: randomUUID(), text })
    this.emit({ type: 'status', state: 'running' })
    this.chain = this.chain.then(() => this.turn(text))
  }

  private async turn(text: string): Promise<void> {
    this.turnStart = Date.now()
    try {
      await this.start()
      const r = await this.conn!.request<{ stopReason: string }>('session/prompt', { sessionId: this.sessionId, prompt: [{ type: 'text', text }] })
      this.flushText()
      const ok = r.stopReason === 'end_turn'
      this.emit({ type: 'result', ok: ok || r.stopReason === 'cancelled', subtype: r.stopReason, durationMs: Date.now() - this.turnStart, costUsd: null, turns: 1, errors: [] })
      this.emit({ type: 'status', state: r.stopReason === 'cancelled' ? 'stopped' : 'idle' })
    } catch (e) {
      this.flushText()
      this.emit({ type: 'error', message: authHint(e instanceof Error ? e.message : String(e)) })
      this.emit({ type: 'status', state: 'idle' })
      // A failed start (for example, no sign-in) is retried from scratch on the next message.
      if (!this.sessionId) {
        this.conn?.kill()
        this.conn = null
        this.ready = null
      }
    }
  }

  async interrupt(): Promise<void> {
    for (const [id] of this.permissions) this.respondPermission(id, 'deny')
    if (this.conn && this.sessionId) this.conn.notify('session/cancel', { sessionId: this.sessionId })
  }

  async configure(config: AgentConfig): Promise<void> {
    this.opts.config = { ...this.opts.config, ...config }
    if (config.model) await this.setModel(config.model)
  }

  close(): void {
    if (this.closed) return
    for (const [id] of this.permissions) this.respondPermission(id, 'deny')
    this.conn?.kill()
    this.emit({ type: 'status', state: 'closed' })
    this.closed = true
  }
}

export function startGeminiSession(opts: ProviderSessionOptions): AgentSession {
  return new GeminiSession(opts)
}

/** Asks Gemini CLI itself whether it is signed in and which models it offers (a throwaway ACP session). */
export async function geminiInfo(env: NodeJS.ProcessEnv): Promise<GeminiInfo> {
  const cmd = geminiCommand(env)
  const conn = new AcpConnection(cmd.command, cmd.args, cmd.env, tmpdir(), () => undefined, async () => ({ outcome: { outcome: 'cancelled' } }))
  try {
    await conn.request('initialize', PROTOCOL)
    try {
      const s = await conn.request<{ models?: AcpModels }>('session/new', { cwd: tmpdir(), mcpServers: [] })
      return {
        signedIn: true,
        models: (s.models?.availableModels ?? []).map((m) => ({ value: m.modelId, displayName: m.name ?? m.modelId, description: m.description ?? '', efforts: [] })),
        current: s.models?.currentModelId ?? null
      }
    } catch (e) {
      const text = e instanceof Error ? e.message : String(e)
      if (/api key|auth|login|credential/i.test(text)) return { signedIn: false, models: [], current: null }
      throw e
    }
  } finally {
    conn.kill()
  }
}

/** Runs Gemini CLI's own Google sign-in (ACP authenticate, oauth-personal). Vesper never sees the tokens. */
export async function geminiLogin(env: NodeJS.ProcessEnv): Promise<void> {
  const cmd = geminiCommand(env)
  const conn = new AcpConnection(cmd.command, cmd.args, cmd.env, tmpdir(), () => undefined, async () => ({ outcome: { outcome: 'cancelled' } }))
  try {
    await conn.request('initialize', PROTOCOL)
    await Promise.race([
      conn.request('authenticate', { methodId: 'oauth-personal' }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Вход не завершён за 5 минут')), 300_000))
    ])
  } finally {
    conn.kill()
  }
}
