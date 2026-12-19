import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type ProjectInfo, type SettingsInfo } from '@shared/ipc'
import type { DiagnosticsReport } from '@shared/diagnostics'
import type { AgentEvent, AgentEventEnvelope, PermissionDecision, SessionSummary, StartSessionRequest } from '@shared/agent'

const api = {
  diagnostics: {
    run: (): Promise<DiagnosticsReport> => ipcRenderer.invoke(IPC.diagnosticsRun)
  },
  projects: {
    openDialog: (): Promise<ProjectInfo | null> => ipcRenderer.invoke(IPC.projectsOpenDialog),
    recent: (): Promise<ProjectInfo[]> => ipcRenderer.invoke(IPC.projectsRecent),
    remove: (path: string): Promise<void> => ipcRenderer.invoke(IPC.projectsRemove, path)
  },
  agent: {
    listSessions: (cwd: string): Promise<SessionSummary[]> => ipcRenderer.invoke(IPC.agentListSessions, cwd),
    start: (req: StartSessionRequest): Promise<{ sessionKey: string; history: AgentEvent[] }> =>
      ipcRenderer.invoke(IPC.agentStart, req),
    send: (key: string, text: string): Promise<void> => ipcRenderer.invoke(IPC.agentSend, key, text),
    interrupt: (key: string): Promise<void> => ipcRenderer.invoke(IPC.agentInterrupt, key),
    respondPermission: (key: string, requestId: string, decision: PermissionDecision): Promise<boolean> =>
      ipcRenderer.invoke(IPC.agentPermission, key, requestId, decision),
    close: (key: string): Promise<void> => ipcRenderer.invoke(IPC.agentClose, key),
    onEvent: (listener: (envelope: AgentEventEnvelope) => void): (() => void) => {
      const handler = (_e: IpcRendererEvent, envelope: AgentEventEnvelope): void => listener(envelope)
      ipcRenderer.on(IPC.agentEvent, handler)
      return () => ipcRenderer.removeListener(IPC.agentEvent, handler)
    }
  },
  settings: {
    get: (): Promise<SettingsInfo> => ipcRenderer.invoke(IPC.settingsGet),
    setApiKey: (key: string | null): Promise<void> => ipcRenderer.invoke(IPC.settingsSetApiKey, key)
  }
}

export type VesperApi = typeof api

contextBridge.exposeInMainWorld('vesper', api)
