import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() } }))

import { InputQueue } from '../../src/main/providers/claude-code/input-queue'
import { StateStore } from '../../src/main/storage/state'
import { Projects } from '../../src/main/workspace/projects'

describe('InputQueue', () => {
  it('delivers pushed items in order, including to a waiting consumer, then ends on close', async () => {
    const q = new InputQueue<number>()
    const it = q[Symbol.asyncIterator]()
    const first = it.next()
    q.push(1)
    q.push(2)
    expect(await first).toEqual({ value: 1, done: false })
    expect(await it.next()).toEqual({ value: 2, done: false })
    q.close()
    expect((await it.next()).done).toBe(true)
  })
})

describe('Projects', () => {
  it('keeps recent folders, most recent first, and drops missing ones', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vesper-'))
    const a = join(dir, 'a')
    const b = join(dir, 'b')
    mkdirSync(a)
    mkdirSync(b)
    const store = new StateStore(join(dir, 'state.json'))
    const projects = new Projects(store)
    projects.touch(a)
    projects.touch(b)
    projects.touch(a)
    expect(projects.recent().map((p) => p.name)).toEqual(['a', 'b'])
    expect(() => projects.touch(join(dir, 'nope'))).toThrow()
    // Persisted across store instances.
    expect(new Projects(new StateStore(join(dir, 'state.json'))).recent()).toHaveLength(2)
  })
})
