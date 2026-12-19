import { watch, type FSWatcher } from 'node:fs'
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { DirEntry, FileContent } from '@shared/workspace'

const MAX_EDITABLE_BYTES = 2 * 1024 * 1024
const HIDDEN = new Set(['.git'])

export const toPosix = (p: string): string => p.split(sep).join('/')

/** Resolves a project-relative path and refuses anything that escapes the project root. */
export function resolveInside(root: string, rel: string): string {
  const abs = resolve(root, rel)
  const r = relative(root, abs)
  if (r.startsWith('..') || isAbsolute(r)) throw new Error(`Путь вне проекта: ${rel}`)
  return abs
}

export async function listDir(root: string, rel: string): Promise<DirEntry[]> {
  const abs = resolveInside(root, rel)
  const entries = await readdir(abs, { withFileTypes: true })
  return entries
    .filter((e) => !HIDDEN.has(e.name) && (e.isDirectory() || e.isFile()))
    .map((e) => ({
      name: e.name,
      path: toPosix(relative(root, join(abs, e.name))),
      type: e.isDirectory() ? ('dir' as const) : ('file' as const)
    }))
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1))
}

export async function readProjectFile(root: string, rel: string): Promise<FileContent> {
  const abs = resolveInside(root, rel)
  const { size } = await stat(abs)
  if (size > MAX_EDITABLE_BYTES) {
    return { path: rel, content: '', size, editable: false, reason: `Файл слишком большой (${Math.round(size / 1024)} КБ)` }
  }
  const buf = await readFile(abs)
  if (buf.subarray(0, 8000).includes(0)) {
    return { path: rel, content: '', size, editable: false, reason: 'Двоичный файл' }
  }
  return { path: rel, content: buf.toString('utf8'), size, editable: true, reason: null }
}

export async function writeProjectFile(root: string, rel: string, content: string): Promise<void> {
  await writeFile(resolveInside(root, rel), content, 'utf8')
}

/** Watches a project recursively and reports changed paths in batches. */
export function watchProject(root: string, onChange: (paths: string[]) => void): () => void {
  const pending = new Set<string>()
  let timer: NodeJS.Timeout | null = null
  let watcher: FSWatcher | null = null
  try {
    watcher = watch(root, { recursive: true }, (_event, filename) => {
      if (!filename) return
      const p = toPosix(filename.toString())
      if (p === '.git' || p.startsWith('.git/') || p.includes('/node_modules/') || p.startsWith('node_modules/')) {
        // Still refresh git status after commits/checkouts, but not on every object write.
        if (!p.startsWith('.git/index') && !p.startsWith('.git/HEAD')) return
      }
      pending.add(p)
      timer ??= setTimeout(() => {
        timer = null
        const batch = [...pending]
        pending.clear()
        onChange(batch)
      }, 200)
    })
    watcher.on('error', () => undefined)
  } catch {
    /* watching is best-effort; manual refresh still works */
  }
  return () => {
    if (timer) clearTimeout(timer)
    watcher?.close()
  }
}
