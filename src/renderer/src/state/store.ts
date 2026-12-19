import { create } from 'zustand'
import type { AgentEvent, AgentInspection, CodexInfo, EffortLevel, GeminiInfo, OllamaPullProgress, OllamaStatus, PermissionDecision, ProviderId, SessionSummary, UsageLimits } from '@shared/agent'
import type { ProjectInfo } from '@shared/ipc'
import { applyEvent, type TimelineItem } from './timeline'
import { useWorkspace } from './workspace'

type View = 'chat' | 'plugins' | 'mcp' | 'skills' | 'diagnostics' | 'settings'
type RunState = 'idle' | 'running' | 'stopped' | 'closed'

interface SessionMeta {
  sessionId: string
  model: string
  permissionMode: string
  agentVersion: string
}

export type LimitProvider = 'claude-code' | 'codex'

interface VesperState {
  view: View
  projects: ProjectInfo[]
  project: ProjectInfo | null
  sessions: SessionSummary[]
  sessionKey: string | null
  resumedId: string | null
  meta: SessionMeta | null
  account: string | null
  runState: RunState
  items: TimelineItem[]
  error: string | null
  sidebarCollapsed: boolean
  inspection: { cwd: string; data: AgentInspection | null; error: string | null; loading: boolean } | null
  draft: string
  paletteOpen: boolean
  provider: ProviderId
  model: string
  effort: EffortLevel | null
  codex: { info: CodexInfo | null; error: string | null; loading: boolean }
  ollama: { status: OllamaStatus | null; error: string | null; loading: boolean; pulls: Record<string, OllamaPullProgress> }
  loadOllama(): Promise<void>
  gemini: { info: GeminiInfo | null; error: string | null; loading: boolean }
  limits: Partial<Record<LimitProvider, { data: UsageLimits | null; error: string | null; loading: boolean }>>
  loadLimits(provider: LimitProvider, force?: boolean): Promise<void>
  loadGemini(): Promise<void>
  onOllamaProgress(p: OllamaPullProgress): void

  loadCodex(): Promise<void>
  setModel(model: string, provider?: ProviderId): void
  setEffort(effort: EffortLevel | null): void
  setPalette(open: boolean): void
  setView(view: View): void
  toggleSidebar(): void
  setDraft(text: string): void
  inspect(force?: boolean): Promise<void>
  loadProjects(): Promise<void>
  openFolder(): Promise<void>
  selectProject(project: ProjectInfo): Promise<void>
  refreshSessions(): Promise<void>
  deleteSessions(ids: string[]): Promise<void>
  startSession(resumeId?: string): Promise<void>
  send(text: string): Promise<void>
  stop(): Promise<void>
  respond(requestKey: string, decision: PermissionDecision): Promise<void>
  handleEvent(sessionKey: string, event: AgentEvent): void
}

const message = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))

export const useVesper = create<VesperState>((set, get) => ({
  view: 'chat',
  paletteOpen: false,
  provider: (localStorage.getItem('vesper.provider') as ProviderId | null) ?? 'claude-code',
  codex: { info: null, error: null, loading: false },
  ollama: { status: null, error: null, loading: false, pulls: {} },
  gemini: { info: null, error: null, loading: false },
  limits: {},
  loadLimits: async (provider, force = false) => {
    const cur = get().limits[provider]
    if (cur?.loading) return
    // The numbers move slowly; ask the agent again at most every 30 s unless the user asks.
    if (!force && cur?.data && Date.now() - cur.data.fetchedAt < 30_000) return
    const cwd = get().project?.path
    if (provider === 'claude-code' && !cwd) return
    set({ limits: { ...get().limits, [provider]: { data: cur?.data ?? null, error: null, loading: true } } })
    try {
      const data = provider === 'codex' ? await window.vesper.agent.codexLimits() : await window.vesper.agent.claudeLimits(cwd!)
      set({ limits: { ...get().limits, [provider]: { data, error: null, loading: false } } })
    } catch (e) {
      set({ limits: { ...get().limits, [provider]: { data: cur?.data ?? null, error: message(e), loading: false } } })
    }
  },
  loadGemini: async () => {
    set({ gemini: { ...get().gemini, loading: true } })
    try {
      set({ gemini: { info: await window.vesper.agent.geminiInfo(), error: null, loading: false } })
    } catch (e) {
      set({ gemini: { info: null, error: message(e), loading: false } })
    }
  },
  loadOllama: async () => {
    set({ ollama: { ...get().ollama, loading: true } })
    try {
      set({ ollama: { ...get().ollama, status: await window.vesper.agent.ollamaStatus(), error: null, loading: false } })
    } catch (e) {
      set({ ollama: { ...get().ollama, error: message(e), loading: false } })
    }
  },
  onOllamaProgress: (p) => {
    set({ ollama: { ...get().ollama, pulls: { ...get().ollama.pulls, [p.name]: p } } })
    if (p.done && !p.error) void get().loadOllama()
  },
  loadCodex: async () => {
    set({ codex: { ...get().codex, loading: true } })
    try {
      set({ codex: { info: await window.vesper.agent.codexInfo(), error: null, loading: false } })
    } catch (e) {
      set({ codex: { info: null, error: message(e), loading: false } })
    }
  },
  model: localStorage.getItem('vesper.model') ?? '',
  effort: (localStorage.getItem('vesper.effort') as EffortLevel | null) || null,
  setModel: (model, provider = get().provider) => {
    localStorage.setItem('vesper.model', model)
    localStorage.setItem('vesper.provider', provider)
    const switched = provider !== get().provider
    // Keep the effort only if the new model supports it; otherwise fall back to that model's default.
    const list = provider === 'codex' ? get().codex.info?.models : provider === 'ollama' || provider === 'gemini' ? [] : get().inspection?.data?.models
    const info = list?.find((m) => m.value === model)
    const effort = get().effort && info?.efforts.includes(get().effort!) ? get().effort : null
    if (!effort) localStorage.removeItem('vesper.effort')
    set({ model, effort, provider })
    // Another provider is another agent: it starts a fresh chat. A local model is too: Ollama cannot
    // swap the model inside a running agent (it has no model list for the agent to check against).
    if (switched || provider === 'ollama') {
      if (get().project) void get().startSession()
      return
    }
    const key = get().sessionKey
    if (key) void window.vesper.agent.configure(key, { model, ...(effort ? { effort } : {}) }).catch((e: unknown) => set({ error: message(e) }))
  },
  setEffort: (effort) => {
    if (effort) localStorage.setItem('vesper.effort', effort)
    else localStorage.removeItem('vesper.effort')
    set({ effort })
    const key = get().sessionKey
    if (key && effort) void window.vesper.agent.configure(key, { effort }).catch((e: unknown) => set({ error: message(e) }))
  },
  setPalette: (open) => set({ paletteOpen: open }),
  projects: [],
  project: null,
  sessions: [],
  sessionKey: null,
  resumedId: null,
  meta: null,
  account: null,
  runState: 'idle',
  items: [],
  error: null,
  sidebarCollapsed: localStorage.getItem('vesper.sidebarCollapsed') === '1',
  inspection: null,
  draft: '',

  setView: (view) => {
    set({ view })
    if (view === 'plugins' || view === 'skills') void get().inspect()
  },
  toggleSidebar: () => {
    const next = !get().sidebarCollapsed
    localStorage.setItem('vesper.sidebarCollapsed', next ? '1' : '0')
    set({ sidebarCollapsed: next })
  },
  setDraft: (draft) => set({ draft }),
  inspect: async (force = false) => {
    const project = get().project
    if (!project) return
    const cur = get().inspection
    if (!force && cur && cur.cwd === project.path && (cur.data || cur.loading)) return
    set({ inspection: { cwd: project.path, data: null, error: null, loading: true } })
    try {
      const data = await window.vesper.agent.inspect(project.path)
      set({ inspection: { cwd: project.path, data, error: null, loading: false } })
      if (data.account) set({ account: data.account })
    } catch (e) {
      set({ inspection: { cwd: project.path, data: null, error: message(e), loading: false } })
    }
  },

  loadProjects: async () => {
    const projects = await window.vesper.projects.recent()
    set({ projects })
    // Reopen the project from last time, if it is still a known project.
    const last = localStorage.getItem('vesper.lastProject')
    const match = last ? projects.find((p) => p.path === last) : undefined
    if (match && !get().project) await get().selectProject(match)
  },

  openFolder: async () => {
    const project = await window.vesper.projects.openDialog()
    if (project) await get().selectProject(project)
  },

  selectProject: async (project) => {
    localStorage.setItem('vesper.lastProject', project.path)
    const prev = get().sessionKey
    if (prev) void window.vesper.agent.close(prev)
    set({ project, sessionKey: null, resumedId: null, items: [], meta: null, runState: 'idle', error: null, view: 'chat', inspection: null })
    await get().loadProjects()
    void useWorkspace.getState().setRoot(project.path)
    await get().refreshSessions()
  },

  deleteSessions: async (ids) => {
    const project = get().project
    if (!project || ids.length === 0) return
    try {
      const n = await window.vesper.agent.deleteSessions(project.path, ids)
      if (n === 0) return
      // The open chat was deleted: start over with an empty one.
      const open = get().resumedId ?? get().meta?.sessionId ?? null
      if (open && ids.includes(open)) await get().startSession()
    } catch (e) {
      set({ error: message(e) })
    }
    await get().refreshSessions()
  },
  refreshSessions: async () => {
    const project = get().project
    if (!project) return
    try {
      set({ sessions: await window.vesper.agent.listSessions(project.path) })
    } catch (e) {
      set({ error: message(e) })
    }
  },

  startSession: async (resumeId) => {
    const project = get().project
    if (!project) return
    const prev = get().sessionKey
    if (prev) void window.vesper.agent.close(prev)
    set({ sessionKey: null, items: [], meta: null, runState: 'idle', error: null, resumedId: resumeId ?? null, view: 'chat' })
    try {
      // Chat history belongs to Claude Code, so resuming one switches back to Claude.
      if (resumeId && get().provider !== 'claude-code') {
        localStorage.setItem('vesper.provider', 'claude-code')
        localStorage.setItem('vesper.model', '')
        set({ provider: 'claude-code', model: '', effort: null })
      }
      const { model, effort, provider } = get()
      const { sessionKey, history } = await window.vesper.agent.start({ provider, cwd: project.path, resumeId, ...(model ? { model } : {}), ...(effort ? { effort } : {}) })
      set({ sessionKey, items: history.reduce(applyEvent, [] as TimelineItem[]) })
    } catch (e) {
      set({ error: message(e) })
    }
  },

  send: async (text) => {
    if (!get().sessionKey) await get().startSession()
    const key = get().sessionKey
    if (!key) return
    try {
      await window.vesper.agent.send(key, text)
    } catch (e) {
      set({ error: message(e) })
    }
  },

  stop: async () => {
    const key = get().sessionKey
    if (key) await window.vesper.agent.interrupt(key).catch((e) => set({ error: message(e) }))
  },

  respond: async (requestKey, decision) => {
    const key = get().sessionKey
    if (key) await window.vesper.agent.respondPermission(key, requestKey.replace(/^p-/, ''), decision)
  },

  handleEvent: (sessionKey, event) => {
    if (sessionKey !== get().sessionKey) return
    switch (event.type) {
      case 'session':
        set({ meta: { sessionId: event.sessionId, model: event.model, permissionMode: event.permissionMode, agentVersion: event.agentVersion } })
        if (!get().resumedId) void get().refreshSessions()
        return
      case 'account':
        set({ account: event.label })
        return
      case 'status':
        set({ runState: event.state })
        if (event.state === 'idle') void get().refreshSessions()
        return
      default:
        set({ items: applyEvent(get().items, event) })
    }
  }
}))
