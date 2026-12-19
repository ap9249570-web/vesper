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
  agentDeleteSessions: 'agent:delete-sessions',
  agentInspect: 'agent:inspect',
  agentConfigure: 'agent:configure',
  voiceStatus: 'voice:status',
  voiceTranscribe: 'voice:transcribe',
  voiceProgress: 'voice:progress',
  codexInfo: 'codex:info',
  claudeLimits: 'agent:claude-limits',
  codexLimits: 'codex:limits',
  codexLogin: 'codex:login',
  geminiInfo: 'gemini:info',
  geminiLogin: 'gemini:login',
  ollamaStatus: 'ollama:status',
  ollamaPull: 'ollama:pull',
  ollamaPullProgress: 'ollama:pull-progress',
  ollamaDelete: 'ollama:delete',
  agentEvent: 'agent:event',
  settingsGet: 'settings:get',
  settingsSetApiKey: 'settings:set-api-key',
  fsList: 'fs:list',
  fsRead: 'fs:read',
  fsWrite: 'fs:write',
  fsWatch: 'fs:watch',
  fsChanged: 'fs:changed',
  gitStatus: 'git:status',
  gitDiff: 'git:diff',
  gitRestore: 'git:restore',
  termCreate: 'terminal:create',
  termWrite: 'terminal:write',
  termResize: 'terminal:resize',
  termKill: 'terminal:kill',
  termData: 'terminal:data',
  termExit: 'terminal:exit',
  pluginsState: 'plugins:state',
  pluginsInstall: 'plugins:install',
  pluginsUninstall: 'plugins:uninstall',
  pluginsSetEnabled: 'plugins:set-enabled',
  marketplaceAdd: 'plugins:marketplace-add',
  marketplaceRemove: 'plugins:marketplace-remove',
  mcpState: 'mcp:state',
  mcpAddPreset: 'mcp:add-preset',
  mcpAddCustom: 'mcp:add-custom',
  mcpRemove: 'mcp:remove'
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
