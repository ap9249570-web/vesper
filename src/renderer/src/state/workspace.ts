import { create } from 'zustand'
import type { DirEntry, GitStatus } from '@shared/workspace'

export interface OpenFile {
  path: string
  content: string
  saved: string
  editable: boolean
  reason: string | null
}

type CenterTab = { kind: 'chat' } | { kind: 'changes' } | { kind: 'file'; path: string }

interface WorkspaceState {
  root: string | null
  children: Record<string, DirEntry[]>
  expanded: Record<string, boolean>
  files: OpenFile[]
  active: CenterTab
  git: GitStatus | null
  terminalOpen: boolean
  treeOpen: boolean
  error: string | null

  setRoot(root: string | null): Promise<void>
  toggleDir(path: string): Promise<void>
  openFile(path: string): Promise<void>
  closeFile(path: string): void
  editFile(path: string, content: string): void
  saveFile(path: string): Promise<void>
  setActive(tab: CenterTab): void
  refreshGit(): Promise<void>
  onFsChanged(paths: string[]): Promise<void>
  toggleTerminal(): void
  toggleTree(): void
}

const errText = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))

export const useWorkspace = create<WorkspaceState>((set, get) => ({
  root: null,
  children: {},
  expanded: {},
  files: [],
  active: { kind: 'chat' },
  git: null,
  terminalOpen: localStorage.getItem('vesper.terminalOpen') === '1',
  treeOpen: localStorage.getItem('vesper.treeOpen') === '1',
  error: null,

  setRoot: async (root) => {
    set({ root, children: {}, expanded: {}, files: [], active: { kind: 'chat' }, git: null, error: null })
    await window.vesper.fs.watch(root)
    if (!root) return
    try {
      const entries = await window.vesper.fs.list(root, '')
      set({ children: { '': entries } })
    } catch (e) {
      set({ error: errText(e) })
    }
    await get().refreshGit()
  },

  toggleDir: async (path) => {
    const { root, expanded, children } = get()
    if (!root) return
    if (expanded[path]) {
      set({ expanded: { ...expanded, [path]: false } })
      return
    }
    set({ expanded: { ...expanded, [path]: true } })
    if (!children[path]) {
      try {
        const entries = await window.vesper.fs.list(root, path)
        set({ children: { ...get().children, [path]: entries } })
      } catch (e) {
        set({ error: errText(e) })
      }
    }
  },

  openFile: async (path) => {
    const { root, files } = get()
    if (!root) return
    if (!files.some((f) => f.path === path)) {
      try {
        const f = await window.vesper.fs.read(root, path)
        set({ files: [...get().files, { path, content: f.content, saved: f.content, editable: f.editable, reason: f.reason }] })
      } catch (e) {
        set({ error: errText(e) })
        return
      }
    }
    set({ active: { kind: 'file', path } })
  },

  closeFile: (path) => {
    const files = get().files.filter((f) => f.path !== path)
    const active = get().active
    set({
      files,
      active: active.kind === 'file' && active.path === path ? (files.at(-1) ? { kind: 'file', path: files.at(-1)!.path } : { kind: 'chat' }) : active
    })
  },

  editFile: (path, content) => set({ files: get().files.map((f) => (f.path === path ? { ...f, content } : f)) }),

  saveFile: async (path) => {
    const { root, files } = get()
    const f = files.find((x) => x.path === path)
    if (!root || !f || !f.editable) return
    try {
      await window.vesper.fs.write(root, path, f.content)
      set({ files: get().files.map((x) => (x.path === path ? { ...x, saved: f.content } : x)) })
    } catch (e) {
      set({ error: errText(e) })
    }
  },

  setActive: (active) => set({ active }),

  refreshGit: async () => {
    const root = get().root
    if (!root) return
    try {
      set({ git: await window.vesper.git.status(root) })
    } catch (e) {
      set({ error: errText(e) })
    }
  },

  onFsChanged: async (paths) => {
    const { root } = get()
    if (!root) return
    // Re-list every loaded directory that contains a changed path.
    const dirs = new Set(paths.map((p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '')))
    const loaded = Object.keys(get().children).filter((d) => dirs.has(d))
    for (const d of loaded) {
      try {
        const entries = await window.vesper.fs.list(root, d)
        set({ children: { ...get().children, [d]: entries } })
      } catch {
        const { [d]: _gone, ...rest } = get().children
        void _gone
        set({ children: rest })
      }
    }
    // Reload open files that changed on disk and have no unsaved edits.
    for (const f of get().files) {
      if (!paths.includes(f.path) || f.content !== f.saved) continue
      try {
        const next = await window.vesper.fs.read(root, f.path)
        set({ files: get().files.map((x) => (x.path === f.path ? { ...x, content: next.content, saved: next.content, editable: next.editable, reason: next.reason } : x)) })
      } catch {
        /* deleted on disk: keep the tab with its last content */
      }
    }
    await get().refreshGit()
  },

  toggleTerminal: () => {
    localStorage.setItem('vesper.terminalOpen', get().terminalOpen ? '0' : '1')
    set({ terminalOpen: !get().terminalOpen })
  },
  toggleTree: () => {
    localStorage.setItem('vesper.treeOpen', get().treeOpen ? '0' : '1')
    set({ treeOpen: !get().treeOpen })
  }
}))
