import { join } from 'node:path'
import { app, BrowserWindow, session, shell } from 'electron'
import { AgentRuntime } from './agent-runtime/runtime'
import { registerIpc } from './ipc/register'
import { ClaudeCodeProvider, claudeBinaryPath } from './providers/claude-code/adapter'
import { makeRunner, PluginManager } from './plugins/cli'
import { McpManager } from './plugins/mcp'
import { startCodexSession } from './providers/codex/adapter'
import { startGeminiSession } from './providers/gemini/adapter'
import { Secrets } from './security/secrets'
import { Terminals } from './terminal/terminals'
import { StateStore } from './storage/state'
import { Projects } from './workspace/projects'
import appIcon from '../../resources/icon.png?asset'
import { stopOllamaProxy } from './providers/ollama-proxy'

let runtime: AgentRuntime | null = null
const terminals = new Terminals()

// Lets E2E tests run against a throwaway profile instead of the user's real one.
if (process.env.VESPER_USER_DATA) app.setPath('userData', process.env.VESPER_USER_DATA)

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#0a0a0c',
    title: 'Vesper',
    icon: appIcon,
    autoHideMenuBar: true,
    // Our own title strip in the page; the OS keeps only its window buttons, drawn over the app's background.
    titleBarStyle: 'hidden',
    ...(process.platform === 'darwin' ? {} : { titleBarOverlay: { color: '#00000000', symbolColor: '#b8b8c8', height: 36 } }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true
    }
  })

  win.once('ready-to-show', () => {
    if (!process.env.VESPER_E2E_PROJECT && !process.env.VESPER_USER_DATA) win.maximize()
    win.show()
  })

  // Never open new Electron windows from content; send http(s) links to the system browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (url !== win.webContents.getURL()) event.preventDefault()
  })

  if (!app.isPackaged && process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

// Opt-in end-to-end test of voice input: Chromium plays this WAV file as the microphone.
if (process.env.VESPER_E2E_FAKE_MIC) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
  app.commandLine.appendSwitch('use-file-for-fake-audio-capture', process.env.VESPER_E2E_FAKE_MIC)
}

app.whenReady().then(() => {
  // The window may use the microphone (voice input) and the clipboard; every other permission is refused.
  const allowed = (permission: string, mediaTypes?: string[]): boolean =>
    permission === 'clipboard-sanitized-write' || (permission === 'media' && (mediaTypes ?? []).every((t) => t === 'audio'))
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) =>
    callback(allowed(permission, (details as { mediaTypes?: string[] }).mediaTypes))
  )
  session.defaultSession.setPermissionCheckHandler((_wc, permission, _origin, details) =>
    permission === 'media' ? (details as { mediaType?: string }).mediaType !== 'video' : allowed(permission)
  )
  const store = new StateStore()
  const secrets = new Secrets(store)
  const projects = new Projects(store)
  const provider = new ClaudeCodeProvider()
  const agentEnv = (): NodeJS.ProcessEnv => {
    // A saved API key wins over the Claude Code login; without one the SDK uses the user's own /login.
    const apiKey = secrets.getApiKey()
    return apiKey ? { ...process.env, ANTHROPIC_API_KEY: apiKey } : { ...process.env }
  }
  runtime = new AgentRuntime(provider, agentEnv, startCodexSession, startGeminiSession)
  const cli = makeRunner(claudeBinaryPath, agentEnv)
  const plugins = new PluginManager(cli)
  const mcp = new McpManager(cli)
  // E2E tests open a fixture folder without the native dialog.
  if (process.env.VESPER_E2E_PROJECT) projects.touch(process.env.VESPER_E2E_PROJECT)
  registerIpc({ runtime, provider, projects, secrets, terminals, plugins, mcp })
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  runtime?.closeAll()
  terminals.killAll()
  stopOllamaProxy()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
