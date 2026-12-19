import { execFile } from 'node:child_process'
import type { CatalogPlugin, InstalledPlugin, Marketplace, PluginsState } from '@shared/plugins'

export type Runner = (args: string[], cwd?: string) => Promise<string>

/** Runs Claude Code's own CLI (`claude plugin …`, `claude mcp …`). Nothing here edits Claude Code's files directly. */
export function makeRunner(binary: () => string, env: () => NodeJS.ProcessEnv): Runner {
  return (args, cwd) =>
    new Promise((resolve, reject) => {
      execFile(binary(), args, { cwd, env: env(), timeout: 180_000, maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
        if (err) {
          const text = cliError(stdout) ?? (stderr.trim() || err.message)
          reject(new Error(text))
        } else resolve(stdout)
      })
    })
}

/** A --json command that fails still prints one JSON line; pull its message out if there is one. */
function cliError(stdout: string): string | null {
  for (const line of stdout.trim().split('\n').reverse()) {
    try {
      const j = JSON.parse(line) as { error?: unknown; message?: unknown }
      if (typeof j.error === 'string') return j.error
      if (typeof j.message === 'string') return j.message
    } catch {
      /* not JSON */
    }
  }
  return null
}

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

export function parseInstalled(raw: unknown): InstalledPlugin[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((p: Record<string, unknown>) =>
    str(p.id) ? [{ id: p.id as string, version: str(p.version) ?? '—', scope: str(p.scope) ?? 'user', enabled: p.enabled === true }] : []
  )
}

export function parseAvailable(raw: unknown): CatalogPlugin[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((p: Record<string, unknown>) => {
    const id = str(p.pluginId)
    if (!id) return []
    const source = (p.source ?? {}) as Record<string, unknown>
    const url = str(source.url) ?? (str(source.repo) ? `https://github.com/${source.repo as string}` : null)
    return [
      {
        id,
        name: str(p.name) ?? id.split('@')[0]!,
        description: str(p.description) ?? '',
        marketplace: str(p.marketplaceName) ?? id.split('@')[1] ?? '',
        version: str(p.version),
        sourceUrl: url && /^https:\/\//.test(url) ? url : null
      }
    ]
  })
}

export function parseMarketplaces(raw: unknown): Marketplace[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((m: Record<string, unknown>) => {
    const name = str(m.name)
    if (!name) return []
    const src = m.source
    const source =
      typeof src === 'string'
        ? src
        : src && typeof src === 'object'
          ? (str((src as Record<string, unknown>).repo) ?? str((src as Record<string, unknown>).url) ?? str((src as Record<string, unknown>).path) ?? '')
          : (str(m.url) ?? str(m.repo) ?? '')
    return [{ name, source }]
  })
}

export class PluginManager {
  constructor(private readonly run: Runner) {}

  async state(): Promise<PluginsState> {
    const [list, markets] = await Promise.all([this.run(['plugin', 'list', '--available', '--json']), this.run(['plugin', 'marketplace', 'list', '--json'])])
    const parsed = JSON.parse(list) as { installed?: unknown; available?: unknown }
    const installed = parseInstalled(parsed.installed)
    const have = new Set(installed.map((p) => p.id))
    return {
      installed,
      available: parseAvailable(parsed.available).filter((p) => !have.has(p.id)),
      marketplaces: parseMarketplaces(JSON.parse(markets))
    }
  }

  async install(id: string): Promise<void> {
    await this.run(['plugin', 'install', id, '--json'])
  }

  async uninstall(id: string, scope: string): Promise<void> {
    const args = ['plugin', 'uninstall', id, '--json']
    if (['user', 'project', 'local'].includes(scope)) args.push('--scope', scope)
    await this.run(args)
  }

  async setEnabled(id: string, enabled: boolean): Promise<void> {
    await this.run(['plugin', enabled ? 'enable' : 'disable', id, '--json'])
  }

  async addMarketplace(source: string): Promise<void> {
    await this.run(['plugin', 'marketplace', 'add', source, '--json'])
  }

  async removeMarketplace(name: string): Promise<void> {
    await this.run(['plugin', 'marketplace', 'remove', name, '--json'])
  }
}
