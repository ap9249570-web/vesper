import { execFile } from 'node:child_process'
import { app } from 'electron'
import { parseVersion, type CheckResult, type DiagnosticsReport } from '@shared/diagnostics'

interface ToolSpec {
  id: CheckResult['id']
  label: string
  command: string
  hint: string
}

const TOOLS: ToolSpec[] = [
  {
    id: 'node',
    label: 'Node.js',
    command: 'node',
    hint: 'Установи Node.js 22 LTS или новее с nodejs.org и перезапусти Vesper.'
  },
  {
    id: 'git',
    label: 'Git',
    command: 'git',
    hint: 'Установи Git с git-scm.com: он нужен для просмотра и отката изменений.'
  },
  {
    id: 'claude',
    label: 'Claude Code CLI',
    command: 'claude',
    hint: 'Установи Claude Code и один раз выполни `claude`, затем `/login`. Или задай API-ключ (появится в настройках на этапе 2).'
  }
]

type Runner = (command: string, args: string[]) => Promise<{ stdout: string; stderr: string }>

const defaultRunner: Runner = (command, args) =>
  new Promise((resolve, reject) => {
    // shell: true lets Windows resolve .cmd shims (npm-installed CLIs) from PATH.
    execFile(
      command,
      args,
      { timeout: 10_000, windowsHide: true, shell: process.platform === 'win32' },
      (error, stdout, stderr) => {
        if (error) reject(Object.assign(error, { stdout, stderr }))
        else resolve({ stdout: String(stdout), stderr: String(stderr) })
      }
    )
  })

export async function checkTool(spec: ToolSpec, run: Runner = defaultRunner): Promise<CheckResult> {
  try {
    const { stdout, stderr } = await run(spec.command, ['--version'])
    const text = `${stdout}\n${stderr}`.trim()
    const version = parseVersion(text)
    return {
      id: spec.id,
      label: spec.label,
      status: 'ok',
      version,
      detail: text.split('\n')[0] ?? '',
      hint: null
    }
  } catch (err) {
    const e = err as Error & { stderr?: string; code?: string | number }
    const notFound =
      e.code === 'ENOENT' ||
      e.code === 127 ||
      /not recognized|not found|не является/i.test(`${e.stderr ?? ''} ${e.message}`)
    return {
      id: spec.id,
      label: spec.label,
      status: notFound ? 'missing' : 'error',
      version: null,
      detail: notFound ? 'Не найдено в PATH' : (e.stderr || e.message).trim().split('\n')[0] ?? '',
      hint: spec.hint
    }
  }
}

export async function runDiagnostics(run: Runner = defaultRunner): Promise<DiagnosticsReport> {
  const checks = await Promise.all(TOOLS.map((t) => checkTool(t, run)))
  return {
    platform: process.platform,
    arch: process.arch,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron ?? 'unknown',
    checkedAt: new Date().toISOString(),
    checks,
    anthropicApiKeyInEnv: Boolean(process.env.ANTHROPIC_API_KEY)
  }
}

export { TOOLS }
