import type { McpServerInfo } from '@shared/mcp'
import type { AgentEvent, AgentInspection, PermissionDecision, SessionSummary, AgentConfig, UsageLimits } from '@shared/agent'

export interface ProviderSessionOptions {
  cwd: string
  resumeId?: string
  config: AgentConfig
  env: Record<string, string | undefined>
  emit: (event: AgentEvent) => void
}

/** One running conversation with an agent. Optional methods exist only when the provider supports them. */
export interface AgentSession {
  send(text: string): void
  interrupt(): Promise<void>
  respondPermission(requestId: string, decision: PermissionDecision): boolean
  /** Switches model or effort live, for the next turns. */
  configure(config: AgentConfig): Promise<void>
  close(): void
}

export interface AgentProvider {
  readonly id: string
  readonly displayName: string
  start(options: ProviderSessionOptions): AgentSession
  listSessions(cwd: string): Promise<SessionSummary[]>
  /** Deletes saved chats of this project; returns how many were removed. */
  deleteSessions(cwd: string, ids: string[]): Promise<number>
  /** Replays a stored transcript as the same events a live session emits. */
  loadHistory(cwd: string, sessionId: string): Promise<AgentEvent[]>
  /** Commands, skills, agents and plugins the agent would load in this folder. */
  inspect(cwd: string, env: Record<string, string | undefined>): Promise<AgentInspection>
  mcpStatus(cwd: string, env: Record<string, string | undefined>): Promise<McpServerInfo[]>
  limits(cwd: string, env: Record<string, string | undefined>): Promise<UsageLimits>
}
