import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type ProjectInfo, type SettingsInfo } from '@shared/ipc'
import type { DiagnosticsReport } from '@shared/diagnostics'
import type { DirEntry, FileContent, GitDiff, GitStatus, WorkspaceChange } from '@shared/workspace'
import type { PluginsState } from '@shared/plugins'
import type { McpCustom, McpState } from '@shared/mcp'
import type { AgentConfig, CodexInfo, GeminiInfo, OllamaPullProgress, OllamaStatus, AgentEvent, AgentEventEnvelope, AgentInspection, PermissionDecision, SessionSummary, StartSessionRequest, UsageLimits } from '@shared/agent'
import type { VoiceProgress, VoiceResult, VoiceStatus } from '@shared/voice'

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, payload: T): void => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api = {
  voice: {
    status: (): Promise<VoiceStatus> => ipcRenderer.invoke(IPC.voiceStatus),
    transcribe: (pcm: Float32Array): Promise<VoiceResult | null> => ipcRenderer.invoke(IPC.voiceTranscribe, pcm),
    onProgress: (listener: (p: VoiceProgress) => void): (() => void) => subscribe(IPC.voiceProgress, listener)
  },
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
    deleteSessions: (cwd: string, ids: string[]): Promise<number> => ipcRenderer.invoke(IPC.agentDeleteSessions, cwd, ids),
    inspect: (cwd: string): Promise<AgentInspection> => ipcRenderer.invoke(IPC.agentInspect, cwd),
    codexInfo: (): Promise<CodexInfo> => ipcRenderer.invoke(IPC.codexInfo),
    codexLimits: (): Promise<UsageLimits> => ipcRenderer.invoke(IPC.codexLimits),
    claudeLimits: (cwd: string): Promise<UsageLimits> => ipcRenderer.invoke(IPC.claudeLimits, cwd),
    codexLogin: (): Promise<void> => ipcRenderer.invoke(IPC.codexLogin),
    geminiInfo: (): Promise<GeminiInfo> => ipcRenderer.invoke(IPC.geminiInfo),
    geminiLogin: (): Promise<void> => ipcRenderer.invoke(IPC.geminiLogin),
    ollamaStatus: (): Promise<OllamaStatus> => ipcRenderer.invoke(IPC.ollamaStatus),
    ollamaPull: (name: string): Promise<boolean> => ipcRenderer.invoke(IPC.ollamaPull, name),
    ollamaDelete: (name: string): Promise<boolean> => ipcRenderer.invoke(IPC.ollamaDelete, name),
    onOllamaProgress: (listener: (p: OllamaPullProgress) => void): (() => void) => subscribe(IPC.ollamaPullProgress, listener),
    configure: (sessionKey: string, config: AgentConfig): Promise<void> => ipcRenderer.invoke(IPC.agentConfigure, sessionKey, config),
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
  fs: {
    list: (cwd: string, rel: string): Promise<DirEntry[]> => ipcRenderer.invoke(IPC.fsList, cwd, rel),
    read: (cwd: string, rel: string): Promise<FileContent> => ipcRenderer.invoke(IPC.fsRead, cwd, rel),
    write: (cwd: string, rel: string, content: string): Promise<void> => ipcRenderer.invoke(IPC.fsWrite, cwd, rel, content),
    watch: (cwd: string | null): Promise<void> => ipcRenderer.invoke(IPC.fsWatch, cwd),
    onChanged: (listener: (change: WorkspaceChange) => void): (() => void) => subscribe(IPC.fsChanged, listener)
  },
  git: {
    status: (cwd: string): Promise<GitStatus> => ipcRenderer.invoke(IPC.gitStatus, cwd),
    diff: (cwd: string, rel: string): Promise<GitDiff> => ipcRenderer.invoke(IPC.gitDiff, cwd, rel),
    restore: (cwd: string, rel: string): Promise<boolean> => ipcRenderer.invoke(IPC.gitRestore, cwd, rel)
  },
  terminal: {
    create: (cwd: string, cols: number, rows: number): Promise<string> => ipcRenderer.invoke(IPC.termCreate, cwd, cols, rows),
    write: (id: string, data: string): Promise<void> => ipcRenderer.invoke(IPC.termWrite, id, data),
    resize: (id: string, cols: number, rows: number): Promise<void> => ipcRenderer.invoke(IPC.termResize, id, cols, rows),
    kill: (id: string): Promise<void> => ipcRenderer.invoke(IPC.termKill, id),
    onData: (listener: (m: { id: string; data: string }) => void): (() => void) => subscribe(IPC.termData, listener),
    onExit: (listener: (m: { id: string; exitCode: number }) => void): (() => void) => subscribe(IPC.termExit, listener)
  },
  plugins: {
    state: (): Promise<PluginsState> => ipcRenderer.invoke(IPC.pluginsState),
    install: (id: string, source: string | null): Promise<boolean> => ipcRenderer.invoke(IPC.pluginsInstall, id, source),
    uninstall: (id: string, scope: string): Promise<boolean> => ipcRenderer.invoke(IPC.pluginsUninstall, id, scope),
    setEnabled: (id: string, enabled: boolean): Promise<void> => ipcRenderer.invoke(IPC.pluginsSetEnabled, id, enabled),
    addMarketplace: (source: string): Promise<boolean> => ipcRenderer.invoke(IPC.marketplaceAdd, source),
    removeMarketplace: (name: string): Promise<void> => ipcRenderer.invoke(IPC.marketplaceRemove, name)
  },
  mcp: {
    state: (cwd: string | null): Promise<McpState> => ipcRenderer.invoke(IPC.mcpState, cwd),
    addPreset: (id: string): Promise<boolean> => ipcRenderer.invoke(IPC.mcpAddPreset, id),
    addCustom: (input: McpCustom): Promise<boolean> => ipcRenderer.invoke(IPC.mcpAddCustom, input),
    remove: (name: string, scope: string | null, cwd: string | null): Promise<boolean> => ipcRenderer.invoke(IPC.mcpRemove, name, scope, cwd)
  },
  settings: {
    get: (): Promise<SettingsInfo> => ipcRenderer.invoke(IPC.settingsGet),
    setApiKey: (key: string | null): Promise<void> => ipcRenderer.invoke(IPC.settingsSetApiKey, key)
  }
}

export type VesperApi = typeof api

contextBridge.exposeInMainWorld('vesper', api)
