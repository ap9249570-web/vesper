import { randomUUID } from 'node:crypto'
import type { WebContents } from 'electron'
import type { AgentConfig, AgentEvent, PermissionDecision, StartSessionRequest } from '@shared/agent'
import { IPC } from '@shared/ipc'
import { ensureOllamaModel, ollamaAgentEnv, ollamaBase } from '../providers/ollama'
import { ollamaProxy } from '../providers/ollama-proxy'
import type { AgentProvider, AgentSession, ProviderSessionOptions } from '../providers/types'

interface LiveSession {
  session: AgentSession
  owner: WebContents
}

/** Owns running agent sessions and routes their events to the window that started them. */
export class AgentRuntime {
  private readonly sessions = new Map<string, LiveSession>()

  constructor(
    private readonly provider: AgentProvider,
    private readonly env: () => Record<string, string | undefined>,
    private readonly startCodex: (options: ProviderSessionOptions) => AgentSession,
    private readonly startGemini: (options: ProviderSessionOptions) => AgentSession
  ) {}

  async start(owner: WebContents, req: StartSessionRequest): Promise<{ sessionKey: string; history: AgentEvent[] }> {
    const codex = req.provider === 'codex'
    const ollama = req.provider === 'ollama'
    const gemini = req.provider === 'gemini'
    let ollamaEnv: Record<string, string | undefined> | null = null
    if (ollama) {
      const { contextTokens } = await ensureOllamaModel(req.model)
      const baseUrl = await ollamaProxy(ollamaBase(this.env() as NodeJS.ProcessEnv))
      ollamaEnv = ollamaAgentEnv(this.env(), req.model!, { baseUrl, contextTokens })
    }
    const history = req.resumeId && !codex && !ollama && !gemini ? await this.provider.loadHistory(req.cwd, req.resumeId) : []
    const sessionKey = randomUUID()
    const session = (codex ? this.startCodex : gemini ? this.startGemini : (o: ProviderSessionOptions) => this.provider.start(o))({
      cwd: req.cwd,
      resumeId: codex || ollama || gemini ? undefined : req.resumeId,
      config: ollama ? { model: req.model } : { model: req.model, effort: req.effort },
      env: ollamaEnv ?? this.env(),
      emit: (event) => {
        if (!owner.isDestroyed()) owner.send(IPC.agentEvent, { sessionKey, event })
        if (event.type === 'status' && event.state === 'closed') this.sessions.delete(sessionKey)
      }
    })
    this.sessions.set(sessionKey, { session, owner })
    owner.once('destroyed', () => this.close(sessionKey))
    return { sessionKey, history }
  }

  mcpStatus(cwd: string) {
    return this.provider.mcpStatus(cwd, this.env())
  }

  limits(cwd: string) {
    return this.provider.limits(cwd, this.env())
  }

  inspect(cwd: string) {
    return this.provider.inspect(cwd, this.env())
  }

  private get(sessionKey: string): AgentSession {
    const live = this.sessions.get(sessionKey)
    if (!live) throw new Error('Сессия не найдена или уже закрыта')
    return live.session
  }

  configure(sessionKey: string, config: AgentConfig): Promise<void> {
    return this.get(sessionKey).configure(config)
  }

  send(sessionKey: string, text: string): void {
    this.get(sessionKey).send(text)
  }

  interrupt(sessionKey: string): Promise<void> {
    return this.get(sessionKey).interrupt()
  }

  respondPermission(sessionKey: string, requestId: string, decision: PermissionDecision): boolean {
    return this.get(sessionKey).respondPermission(requestId, decision)
  }

  close(sessionKey: string): void {
    this.sessions.get(sessionKey)?.session.close()
    this.sessions.delete(sessionKey)
  }

  closeAll(): void {
    for (const key of [...this.sessions.keys()]) this.close(key)
  }
}
