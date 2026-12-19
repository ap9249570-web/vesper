import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '@shared/ipc'
import type { DiagnosticsReport } from '@shared/diagnostics'

const api = {
  diagnostics: {
    run: (): Promise<DiagnosticsReport> => ipcRenderer.invoke(IPC.diagnosticsRun)
  }
}

export type VesperApi = typeof api

contextBridge.exposeInMainWorld('vesper', api)
