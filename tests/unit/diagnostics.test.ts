import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getVersion: () => '0.0.0-test' } }))

import { parseVersion, DiagnosticsReportSchema } from '@shared/diagnostics'
import { checkTool, runDiagnostics, TOOLS } from '../../src/main/diagnostics'

const node = TOOLS.find((t) => t.id === 'node')!

describe('parseVersion', () => {
  it('reads versions from real-world --version outputs', () => {
    expect(parseVersion('v22.23.5')).toBe('22.23.5')
    expect(parseVersion('git version 2.47.1.windows.2')).toBe('2.47.1')
    expect(parseVersion('2.1.200 (Claude Code)')).toBe('2.1.200')
  })
  it('returns null when there is no version', () => {
    expect(parseVersion('command not found')).toBeNull()
  })
})

describe('checkTool', () => {
  it('reports ok with the parsed version', async () => {
    const result = await checkTool(node, async () => ({ stdout: 'v22.23.5\n', stderr: '' }))
    expect(result).toMatchObject({ status: 'ok', version: '22.23.5', hint: null })
  })

  it('reports missing on ENOENT', async () => {
    const result = await checkTool(node, async () => {
      throw Object.assign(new Error('spawn node ENOENT'), { code: 'ENOENT' })
    })
    expect(result.status).toBe('missing')
    expect(result.hint).toBeTruthy()
  })

  it('reports missing for the Windows "not recognized" message, including Russian Windows', async () => {
    for (const stderr of [
      "'claude' is not recognized as an internal or external command",
      "'claude' не является внутренней или внешней командой"
    ]) {
      const result = await checkTool(node, async () => {
        throw Object.assign(new Error('Command failed'), { code: 1, stderr })
      })
      expect(result.status).toBe('missing')
    }
  })

  it('reports error for other failures', async () => {
    const result = await checkTool(node, async () => {
      throw Object.assign(new Error('Command failed'), { code: 3, stderr: 'segfault' })
    })
    expect(result).toMatchObject({ status: 'error', detail: 'segfault' })
  })
})

describe('runDiagnostics', () => {
  it('produces a report that matches the IPC schema', async () => {
    const report = await runDiagnostics(async () => ({ stdout: '1.2.3', stderr: '' }))
    expect(() => DiagnosticsReportSchema.parse(report)).not.toThrow()
    expect(report.checks.map((c) => c.id)).toEqual(['node', 'git', 'claude'])
  })
})
