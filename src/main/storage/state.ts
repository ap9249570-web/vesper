import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { app } from 'electron'

/** Small JSON store for app state (recent projects, settings). Written atomically. */
export interface PersistedState {
  recentProjects: Array<{ path: string; openedAt: number }>
  /** API key encrypted with Electron safeStorage (Windows DPAPI), base64. Never stored in plain text. */
  encryptedApiKey: string | null
}

const DEFAULT_STATE: PersistedState = { recentProjects: [], encryptedApiKey: null }

export class StateStore {
  private state: PersistedState

  constructor(private readonly file: string = join(app.getPath('userData'), 'vesper-state.json')) {
    this.state = this.read()
  }

  private read(): PersistedState {
    try {
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<PersistedState>
      return { ...DEFAULT_STATE, ...raw }
    } catch {
      return { ...DEFAULT_STATE }
    }
  }

  get(): PersistedState {
    return this.state
  }

  update(patch: Partial<PersistedState>): PersistedState {
    this.state = { ...this.state, ...patch }
    mkdirSync(dirname(this.file), { recursive: true })
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8')
    renameSync(tmp, this.file)
    return this.state
  }
}
