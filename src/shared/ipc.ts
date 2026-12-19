/** IPC channel names shared by main, preload and renderer. */
export const IPC = {
  diagnosticsRun: 'diagnostics:run',
  projectsOpenDialog: 'projects:open-dialog',
  projectsRecent: 'projects:recent',
  projectsRemove: 'projects:remove',
  agentStart: 'agent:start',
  agentSend: 'agent:send',
  agentInterrupt: 'agent:interrupt',
  agentPermission: 'agent:permission',
  agentClose: 'agent:close',
  agentListSessions: 'agent:list-sessions',
  agentEvent: 'agent:event',
  settingsGet: 'settings:get',
  settingsSetApiKey: 'settings:set-api-key'
} as const

export interface ProjectInfo {
  path: string
  name: string
  openedAt: number
}

export interface SettingsInfo {
  hasApiKey: boolean
  encryptionAvailable: boolean
}
