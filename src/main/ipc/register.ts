import { BrowserWindow, dialog, ipcMain } from 'electron'
import { z } from 'zod'
import { IPC, type SettingsInfo } from '@shared/ipc'
import type { AgentRuntime } from '../agent-runtime/runtime'
import { runDiagnostics } from '../diagnostics'
import type { AgentProvider } from '../providers/types'
import type { Secrets } from '../security/secrets'
import type { Terminals } from '../terminal/terminals'
import { listDir, readProjectFile, watchProject, writeProjectFile } from '../workspace/files'
import { gitDiff, gitRestore, gitStatus } from '../workspace/git'
import type { Projects } from '../workspace/projects'
import type { PluginManager } from '../plugins/cli'
import { MarketplaceNameSchema, MarketplaceSourceSchema, PluginIdSchema } from '@shared/plugins'

const Key = z.string().uuid()
const Text = z.string().min(1).max(200_000)
const Decision = z.enum(['allow', 'allow_always', 'deny'])
const StartReq = z.object({ cwd: z.string().min(1), resumeId: z.string().uuid().optional() })

interface Deps {
  runtime: AgentRuntime
  provider: AgentProvider
  projects: Projects
  secrets: Secrets
  terminals: Terminals
  plugins: PluginManager
}

const Rel = z.string().max(4096)

export function registerIpc({ runtime, provider, projects, secrets, terminals, plugins }: Deps): void {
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
  ipcMain.handle(IPC.agentInspect, (_e, cwd: unknown) => runtime.inspect(assertKnownProject(z.string().parse(cwd))))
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

  // Files: always resolved inside a known project root.
  const root = (cwd: unknown): string => assertKnownProject(z.string().parse(cwd))
  ipcMain.handle(IPC.fsList, (_e, cwd: unknown, rel: unknown) => listDir(root(cwd), Rel.parse(rel)))
  ipcMain.handle(IPC.fsRead, (_e, cwd: unknown, rel: unknown) => readProjectFile(root(cwd), Rel.parse(rel)))
  ipcMain.handle(IPC.fsWrite, (_e, cwd: unknown, rel: unknown, content: unknown) =>
    writeProjectFile(root(cwd), Rel.parse(rel), z.string().max(4 * 1024 * 1024).parse(content))
  )
  const watchers = new Map<number, () => void>()
  ipcMain.handle(IPC.fsWatch, (e, cwd: unknown) => {
    const id = e.sender.id
    watchers.get(id)?.()
    watchers.delete(id)
    if (cwd === null) return
    const r = root(cwd)
    const stop = watchProject(r, (paths) => !e.sender.isDestroyed() && e.sender.send(IPC.fsChanged, { root: r, paths }))
    watchers.set(id, stop)
    e.sender.once('destroyed', () => {
      watchers.get(id)?.()
      watchers.delete(id)
    })
  })

  ipcMain.handle(IPC.gitStatus, (_e, cwd: unknown) => gitStatus(root(cwd)))
  ipcMain.handle(IPC.gitDiff, (_e, cwd: unknown, rel: unknown) => gitDiff(root(cwd), Rel.parse(rel)))
  ipcMain.handle(IPC.gitRestore, async (e, cwd: unknown, rel: unknown) => {
    const r = root(cwd)
    const path = Rel.parse(rel)
    const win = BrowserWindow.fromWebContents(e.sender)
    const opts = {
      type: 'warning' as const,
      buttons: ['Откатить', 'Отмена'],
      defaultId: 1,
      cancelId: 1,
      title: 'Откатить изменения',
      message: `Вернуть ${path} к последнему коммиту?`,
      detail: 'Изменения в этом файле будут потеряны. Новый неотслеживаемый файл будет удалён.'
    }
    const { response } = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
    if (response !== 0) return false
    await gitRestore(r, path)
    return true
  })

  ipcMain.handle(IPC.termCreate, (e, cwd: unknown, cols: unknown, rows: unknown) =>
    terminals.create(e.sender, root(cwd), z.number().int().min(2).max(1000).parse(cols), z.number().int().min(1).max(500).parse(rows))
  )
  ipcMain.handle(IPC.termWrite, (_e, id: unknown, data: unknown) => terminals.write(Key.parse(id), z.string().max(1_000_000).parse(data)))
  ipcMain.handle(IPC.termResize, (_e, id: unknown, cols: unknown, rows: unknown) =>
    terminals.resize(Key.parse(id), z.number().int().parse(cols), z.number().int().parse(rows))
  )
  ipcMain.handle(IPC.termKill, (_e, id: unknown) => terminals.kill(Key.parse(id)))

  // Plugins go through Claude Code's own plugin manager. Installing runs third-party code later, so main asks first.
  const confirm = async (sender: Electron.WebContents, message: string, detail: string, ok: string): Promise<boolean> => {
    const win = BrowserWindow.fromWebContents(sender)
    const opts = { type: 'question' as const, buttons: [ok, 'Отмена'], defaultId: 0, cancelId: 1, message, detail }
    const res = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts)
    return res.response === 0
  }
  ipcMain.handle(IPC.pluginsState, () => plugins.state())
  ipcMain.handle(IPC.pluginsInstall, async (e, id: unknown, source: unknown) => {
    const pid = PluginIdSchema.parse(id)
    const src = z.string().max(500).nullable().parse(source ?? null)
    const detail = `Плагин добавит агенту скиллы, команды, хуки или MCP-серверы и будет работать с твоими правами.${src ? `\nИсточник: ${src}` : ''}\nСтавь только плагины, которым доверяешь.`
    if (!(await confirm(e.sender, `Установить плагин ${pid}?`, detail, 'Установить'))) return false
    await plugins.install(pid)
    return true
  })
  ipcMain.handle(IPC.pluginsUninstall, async (e, id: unknown, scope: unknown) => {
    const pid = PluginIdSchema.parse(id)
    if (!(await confirm(e.sender, `Удалить плагин ${pid}?`, 'Его данные тоже будут удалены.', 'Удалить'))) return false
    await plugins.uninstall(pid, z.string().max(20).parse(scope))
    return true
  })
  ipcMain.handle(IPC.pluginsSetEnabled, (_e, id: unknown, enabled: unknown) => plugins.setEnabled(PluginIdSchema.parse(id), z.boolean().parse(enabled)))
  ipcMain.handle(IPC.marketplaceAdd, async (e, source: unknown) => {
    const src = MarketplaceSourceSchema.parse(source)
    if (!(await confirm(e.sender, 'Добавить маркетплейс плагинов?', `Источник: ${src}\nИз него можно будет ставить плагины. Добавляй только источники, которым доверяешь.`, 'Добавить'))) return false
    await plugins.addMarketplace(src)
    return true
  })
  ipcMain.handle(IPC.marketplaceRemove, (_e, name: unknown) => plugins.removeMarketplace(MarketplaceNameSchema.parse(name)))

  ipcMain.handle(IPC.settingsGet, (): SettingsInfo => ({
    hasApiKey: secrets.hasApiKey(),
    encryptionAvailable: secrets.available()
  }))
  ipcMain.handle(IPC.settingsSetApiKey, (_e, key: unknown) => {
    secrets.setApiKey(z.string().max(500).nullable().parse(key))
  })
}
