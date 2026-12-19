import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { listDir, readProjectFile, resolveInside } from '../../src/main/workspace/files'
import { parsePorcelain } from '../../src/main/workspace/git'

describe('resolveInside', () => {
  const root = join(tmpdir(), 'proj')
  it('allows paths inside the project', () => {
    expect(resolveInside(root, 'src/a.ts')).toBe(join(root, 'src', 'a.ts'))
  })
  it('refuses paths that escape the project', () => {
    expect(() => resolveInside(root, '../secret.txt')).toThrow()
    expect(() => resolveInside(root, join(tmpdir(), 'other'))).toThrow()
  })
})

describe('listDir / readProjectFile', () => {
  it('lists dirs first, hides .git, and refuses binary files', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vesper-fs-'))
    mkdirSync(join(root, '.git'))
    mkdirSync(join(root, 'src'))
    writeFileSync(join(root, 'b.txt'), 'hi')
    writeFileSync(join(root, 'img.bin'), Buffer.from([1, 0, 2]))
    expect((await listDir(root, '')).map((e) => e.name)).toEqual(['src', 'b.txt', 'img.bin'])
    expect(await readProjectFile(root, 'b.txt')).toMatchObject({ content: 'hi', editable: true })
    expect(await readProjectFile(root, 'img.bin')).toMatchObject({ editable: false })
  })
})

describe('parsePorcelain', () => {
  it('parses modified, untracked and renamed entries', () => {
    const out = [' M src/a.ts', '?? new file.txt', 'R  new.ts', 'old.ts', ''].join('\0')
    expect(parsePorcelain(out)).toEqual([
      { code: ' M', path: 'src/a.ts' },
      { code: '??', path: 'new file.txt' },
      { code: 'R ', path: 'new.ts' }
    ])
  })
})
