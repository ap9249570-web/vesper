import { BrowserWindow, dialog, ipcMain } from 'electron'
import { z } from 'zod'
import { IPC, type SettingsInfo } from '@shared/ipc'
import type { AgentRuntime } from '../agent-runtime/runtime'
import { runDiagnostics } from '../diagnostics'
import type { AgentProvider } from '../providers/types'
import type { Secrets } from '../security/secrets'
import type { Projects } from '../workspace/projects'

const Key = z.string().uuid()
const Text = z.string().min(1).max(200_000)
const Decision = z.enum(['allow', 'allow_always', 'deny'])
const StartReq = z.object({ cwd: z.string().min(1), resumeId: z.string().uuid().optional() })

interface Deps {
  runtime: AgentRuntime
  provider: AgentProvider
  projects: Projects
  secrets: Secrets
}

export function registerIpc({ runtime, provider, projects, secrets }: Deps): void {
  /** The agent may only run in folders the user picked through the dialog (kept in recent projects). */
  const assertKnownProject = (cwd: string): string => {
    const match = projects.recent().find((p) => p.path === cwd)
    if (!match) throw new Error('Эта папка не открыта как проект. Открой её через «Открыть папку».')
    return match.path
  }

  ipcMain.handle(IPC.diagnosticsRun, () => runDiagnostics())

  ipcMain.handle(IPC.projectsRecent, () => projects.recent())
  ipcMain.handle(IPC.projectsOpenDialog, async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const opts = { title: 'Открыть папку проекта', properties: ['openDirectory' as const] }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    const picked = res.filePaths[0]
    return res.canceled || !picked ? null : projects.touch(picked)
  })
  ipcMain.handle(IPC.projectsRemove, (_e, path: unknown) => projects.remove(z.string().parse(path)))

  ipcMain.handle(IPC.agentListSessions, (_e, cwd: unknown) => provider.listSessions(assertKnownProject(z.string().parse(cwd))))
  ipcMain.handle(IPC.agentStart, (e, req: unknown) => {
    const parsed = StartReq.parse(req)
    const cwd = assertKnownProject(parsed.cwd)
    projects.touch(cwd)
    return runtime.start(e.sender, { cwd, resumeId: parsed.resumeId })
  })
  ipcMain.handle(IPC.agentSend, (_e, key: unknown, text: unknown) => runtime.send(Key.parse(key), Text.parse(text)))
  ipcMain.handle(IPC.agentInterrupt, (_e, key: unknown) => runtime.interrupt(Key.parse(key)))
  ipcMain.handle(IPC.agentPermission, (_e, key: unknown, requestId: unknown, decision: unknown) =>
    runtime.respondPermission(Key.parse(key), Key.parse(requestId), Decision.parse(decision))
  )
  ipcMain.handle(IPC.agentClose, (_e, key: unknown) => runtime.close(Key.parse(key)))

  ipcMain.handle(IPC.settingsGet, (): SettingsInfo => ({
    hasApiKey: secrets.hasApiKey(),
    encryptionAvailable: secrets.available()
  }))
  ipcMain.handle(IPC.settingsSetApiKey, (_e, key: unknown) => {
    secrets.setApiKey(z.string().max(500).nullable().parse(key))
  })
}
