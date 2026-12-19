/**
 * Provider-neutral agent events. Every adapter maps its own protocol to these,
 * and the renderer draws only these. Nothing here is synthesized by the UI.
 */
export type PermissionModeId = 'default' | 'acceptEdits' | 'plan' | 'bypassPermissions' | 'dontAsk' | 'auto'

export type AgentEvent =
  | {
      type: 'session'
      sessionId: string
      model: string
      permissionMode: string
      cwd: string
      agentVersion: string
    }
  | { type: 'account'; label: string }
  | { type: 'user'; id: string; text: string }
  | { type: 'text_delta'; messageId: string; index: number; text: string }
  | { type: 'text'; messageId: string; index: number; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown>; parentId: string | null }
  | { type: 'tool_result'; toolUseId: string; content: string; isError: boolean }
  | {
      type: 'permission_request'
      requestId: string
      toolName: string
      input: Record<string, unknown>
      title: string | null
      description: string | null
      reason: string | null
      canAlwaysAllow: boolean
    }
  | { type: 'permission_resolved'; requestId: string; decision: PermissionDecision }
  | {
      type: 'result'
      ok: boolean
      subtype: string
      durationMs: number
      costUsd: number | null
      turns: number
      errors: string[]
    }
  | { type: 'error'; message: string }
  | { type: 'status'; state: 'running' | 'idle' | 'stopped' | 'closed' }

export type PermissionDecision = 'allow' | 'allow_always' | 'deny'

export interface AgentEventEnvelope {
  sessionKey: string
  event: AgentEvent
}

/** Effort names across providers (Claude: low…max; Codex adds minimal, ultra, persistent). */
export type EffortLevel = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra' | 'persistent'
export const EFFORT_LEVELS: EffortLevel[] = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent']
export type ProviderId = 'claude-code' | 'codex' | 'ollama' | 'gemini'

/** Model and reasoning effort for a session. Empty means the agent's own default. */
export interface AgentConfig {
  model?: string
  effort?: EffortLevel
}

export interface ModelOption {
  value: string
  displayName: string
  description: string
  efforts: string[]
}

/** What Codex reports about itself: models and the signed-in account (null when signed out). */
export interface CodexInfo {
  models: (ModelOption & { isDefault: boolean })[]
  account: string | null
  plan: string | null
}

/** What Gemini CLI reports: sign-in state and the models it offers once signed in. */
export interface GeminiInfo {
  signedIn: boolean
  models: ModelOption[]
  current: string | null
}

export interface OllamaModel {
  name: string
  sizeBytes: number
  parameters: string | null
  quantization: string | null
  family: string | null
  /** Whether the model can call tools (the agent needs this); null when Ollama did not say. */
  tools: boolean | null
  /** num_ctx baked into the model (its Modelfile); null means Ollama's server default applies. */
  contextSet: number | null
}

export interface OllamaStatus {
  running: boolean
  version: string | null
  models: OllamaModel[]
}

export interface OllamaPullProgress {
  name: string
  status: string
  fraction: number | null
  done: boolean
  error: string | null
}

export interface StartSessionRequest extends AgentConfig {
  provider?: ProviderId
  cwd: string
  /** Resume an existing transcript by its id. */
  resumeId?: string
}

export interface SessionSummary {
  id: string
  title: string
  lastModified: number
  gitBranch: string | null
}

/** What Claude Code will load in a project, read from the real agent without sending a prompt. */
export interface AgentInspection {
  commands: Array<{ name: string; description: string; argumentHint: string }>
  agents: Array<{ name: string; description: string }>
  plugins: Array<{ id: string; enabled: boolean }>
  models: ModelOption[]
  account: string | null
}

/** One usage window of a subscription, exactly as the provider reports it. */
export interface UsageWindow {
  label: string
  /** Share of the window already used, 0-100; null when the provider gave no number. */
  usedPercent: number | null
  /** When the window resets, ms since epoch; null when unknown. */
  resetsAt: number | null
}

export interface UsageLimits {
  provider: 'claude-code' | 'codex'
  /** False when plan limits do not apply (API key sign-in), with the reason in note. */
  available: boolean
  windows: UsageWindow[]
  note: string | null
  fetchedAt: number
}
