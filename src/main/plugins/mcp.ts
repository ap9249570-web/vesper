import type { McpCustom, McpPreset } from '@shared/mcp'
import type { Runner } from './cli'

interface PresetDef extends McpPreset {
  platforms?: NodeJS.Platform[]
  config: { command: string; args: string[] }
}

// Each preset is the install command its own project documents. Nothing here is a Vesper-made server.
const PRESETS: PresetDef[] = [
  {
    id: 'playwright',
    title: 'Браузер (Playwright)',
    description: 'Агент открывает сайты, кликает, заполняет формы, делает скриншоты и проверяет свой интерфейс. От Microsoft.',
    requires: 'Node.js',
    warning: null,
    config: { command: 'npx', args: ['@playwright/mcp@latest'] }
  },
  {
    id: 'context7',
    title: 'Свежая документация (Context7)',
    description: 'Агент берёт актуальную документацию библиотек вместо устаревшей памяти.',
    requires: 'Node.js',
    warning: null,
    config: { command: 'npx', args: ['-y', '@upstash/context7-mcp'] }
  },
  {
    id: 'sequential-thinking',
    title: 'Пошаговое мышление',
    description: 'Инструмент для разбора сложных задач по шагам. Официальный пример MCP.',
    requires: 'Node.js',
    warning: null,
    config: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-sequential-thinking'] }
  },
  {
    id: 'windows-mcp',
    title: 'Управление Windows',
    description: 'Агент видит экран и управляет окнами, мышью и клавиатурой: открывает программы, кликает, печатает. Проект Windows-MCP.',
    requires: 'uv (Python)',
    warning: 'Агент получит управление твоим компьютером. Каждое действие всё равно спрашивает разрешение, но включай только если доверяешь задаче.',
    platforms: ['win32'],
    config: { command: 'uvx', args: ['windows-mcp', 'serve'] }
  }
]

export function presetsFor(platform: NodeJS.Platform): McpPreset[] {
  return PRESETS.filter((p) => !p.platforms || p.platforms.includes(platform)).map(({ id, title, description, requires, warning }) => ({ id, title, description, requires, warning }))
}

export function presetById(id: string): PresetDef | undefined {
  return PRESETS.find((p) => p.id === id)
}

/** Splits a command line on spaces, keeping "quoted parts" together. */
export function splitCommand(line: string): string[] {
  const out: string[] = []
  for (const m of line.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)) out.push(m[1] ?? m[2] ?? m[3]!)
  return out
}

/** Native Windows cannot spawn npx/npm directly from Claude Code; its docs say to wrap them in cmd /c. */
export function stdioConfig(command: string, args: string[], platform: NodeJS.Platform): { type: 'stdio'; command: string; args: string[] } {
  if (platform === 'win32' && /^(npx|npm|pnpm|yarn)(\.cmd)?$/i.test(command)) return { type: 'stdio', command: 'cmd', args: ['/c', command, ...args] }
  return { type: 'stdio', command, args }
}

export class McpManager {
  constructor(
    private readonly run: Runner,
    private readonly platform: NodeJS.Platform = process.platform
  ) {}

  private add(name: string, config: object): Promise<string> {
    return this.run(['mcp', 'add-json', name, JSON.stringify(config), '--scope', 'user'])
  }

  async addPreset(id: string): Promise<void> {
    const p = presetById(id)
    if (!p || (p.platforms && !p.platforms.includes(this.platform))) throw new Error('Неизвестный набор')
    await this.add(p.id, stdioConfig(p.config.command, p.config.args, this.platform))
  }

  async addCustom(c: McpCustom): Promise<void> {
    if (c.type === 'http') {
      await this.add(c.name, { type: 'http', url: c.url })
      return
    }
    const [command, ...args] = splitCommand(c.command)
    if (!command) throw new Error('Пустая команда')
    await this.add(c.name, stdioConfig(command, args, this.platform))
  }

  async remove(name: string, scope: string | null, cwd: string | undefined): Promise<void> {
    const args = ['mcp', 'remove', name]
    if (scope && ['user', 'project', 'local'].includes(scope)) args.push('--scope', scope)
    await this.run(args, cwd)
  }
}
