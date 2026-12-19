import { create } from 'zustand'
import type { AgentEvent, PermissionDecision, SessionSummary } from '@shared/agent'
import type { ProjectInfo } from '@shared/ipc'
import { applyEvent, type TimelineItem } from './timeline'
import { useWorkspace } from './workspace'

type View = 'chat' | 'diagnostics' | 'settings'
type RunState = 'idle' | 'running' | 'stopped' | 'closed'

interface SessionMeta {
  sessionId: string
  model: string
  permissionMode: string
  agentVersion: string
}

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

  setView(view: View): void
  loadProjects(): Promise<void>
  openFolder(): Promise<void>
  selectProject(project: ProjectInfo): Promise<void>
  refreshSessions(): Promise<void>
  startSession(resumeId?: string): Promise<void>
  send(text: string): Promise<void>
  stop(): Promise<void>
  respond(requestKey: string, decision: PermissionDecision): Promise<void>
  handleEvent(sessionKey: string, event: AgentEvent): void
}

const message = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))

export const useVesper = create<VesperState>((set, get) => ({
  view: 'chat',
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

  setView: (view) => set({ view }),

  loadProjects: async () => {
    set({ projects: await window.vesper.projects.recent() })
  },

  openFolder: async () => {
    const project = await window.vesper.projects.openDialog()
    if (project) await get().selectProject(project)
  },

  selectProject: async (project) => {
    const prev = get().sessionKey
    if (prev) void window.vesper.agent.close(prev)
    set({ project, sessionKey: null, resumedId: null, items: [], meta: null, runState: 'idle', error: null, view: 'chat' })
    await get().loadProjects()
    void useWorkspace.getState().setRoot(project.path)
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
      const { sessionKey, history } = await window.vesper.agent.start({ cwd: project.path, resumeId })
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
