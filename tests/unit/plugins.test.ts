import { describe, expect, it } from 'vitest'
import { parseAvailable, parseInstalled, parseMarketplaces, PluginManager } from '../../src/main/plugins/cli'
import { MarketplaceSourceSchema, PluginIdSchema } from '../../src/shared/plugins'

describe('plugin CLI parsing', () => {
  it('reads installed plugins from `claude plugin list --json`', () => {
    expect(parseInstalled([{ id: 'a@m', version: '1.0.0', scope: 'user', enabled: false, installPath: '/x' }, { nope: 1 }])).toEqual([
      { id: 'a@m', version: '1.0.0', scope: 'user', enabled: false }
    ])
  })

  it('reads the catalog and keeps only https source links', () => {
    const out = parseAvailable([
      { pluginId: 'p@dir', name: 'p', description: 'd', marketplaceName: 'dir', version: '2', source: { source: 'url', url: 'https://github.com/o/p.git' } },
      { pluginId: 'q@dir', source: { source: 'github', repo: 'o/q' } },
      { pluginId: 'r@dir', source: { source: 'url', url: 'file:///etc' } }
    ])
    expect(out.map((p) => p.sourceUrl)).toEqual(['https://github.com/o/p.git', 'https://github.com/o/q', null])
    expect(out[1]).toMatchObject({ name: 'q', marketplace: 'dir', description: '', version: null })
  })

  it('reads marketplaces in either source shape', () => {
    expect(parseMarketplaces([{ name: 'a', source: { source: 'github', repo: 'o/a' } }, { name: 'b', source: 'https://x/y.git' }])).toEqual([
      { name: 'a', source: 'o/a' },
      { name: 'b', source: 'https://x/y.git' }
    ])
  })

  it('never lets an id or source look like a CLI flag', () => {
    expect(PluginIdSchema.safeParse('--force').success).toBe(false)
    expect(PluginIdSchema.safeParse('good-plugin@market').success).toBe(true)
    expect(MarketplaceSourceSchema.safeParse('-x').success).toBe(false)
  })
})

describe('PluginManager', () => {
  it('hides installed plugins from the catalog and passes the right CLI args', async () => {
    const calls: string[][] = []
    const run = async (args: string[]): Promise<string> => {
      calls.push(args)
      if (args[0] === 'list')
        return JSON.stringify({ installed: [{ id: 'a@m', version: '1', scope: 'user', enabled: true }], available: [{ pluginId: 'a@m' }, { pluginId: 'b@m' }] })
      if (args[0] === 'marketplace') return '[]'
      return '{"outcome":"ok"}'
    }
    const pm = new PluginManager(run)
    const s = await pm.state()
    expect(s.available.map((p) => p.id)).toEqual(['b@m'])
    await pm.setEnabled('a@m', false)
    await pm.uninstall('a@m', 'synced')
    await pm.install('b@m')
    expect(calls.slice(2)).toEqual([
      ['disable', 'a@m', '--json'],
      ['uninstall', 'a@m', '--json'],
      ['install', 'b@m', '--json']
    ])
  })
})
