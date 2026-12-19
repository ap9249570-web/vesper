import { statSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import type { ProjectInfo } from '@shared/ipc'
import type { StateStore } from '../storage/state'

const MAX_RECENT = 12

export function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

export class Projects {
  constructor(private readonly store: StateStore) {}

  recent(): ProjectInfo[] {
    return this.store
      .get()
      .recentProjects.filter((p) => isDirectory(p.path))
      .map((p) => ({ ...p, name: basename(p.path) || p.path }))
  }

  touch(path: string): ProjectInfo {
    const abs = resolve(path)
    if (!isDirectory(abs)) throw new Error(`Папка не найдена: ${abs}`)
    const openedAt = Date.now()
    const rest = this.store.get().recentProjects.filter((p) => p.path !== abs)
    this.store.update({ recentProjects: [{ path: abs, openedAt }, ...rest].slice(0, MAX_RECENT) })
    return { path: abs, name: basename(abs) || abs, openedAt }
  }

  remove(path: string): void {
    this.store.update({ recentProjects: this.store.get().recentProjects.filter((p) => p.path !== path) })
  }
}
