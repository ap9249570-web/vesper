export interface DirEntry {
  name: string
  /** Path relative to the project root, with forward slashes. */
  path: string
  type: 'file' | 'dir'
}

export interface FileContent {
  path: string
  content: string
  size: number
  /** Binary or too large files are not opened in the editor. */
  editable: boolean
  reason: string | null
}

export interface GitFileStatus {
  path: string
  /** Two-letter porcelain code, e.g. " M", "??", "A ", " D". */
  code: string
}

export interface GitStatus {
  isRepo: boolean
  branch: string | null
  files: GitFileStatus[]
}

export interface GitDiff {
  path: string
  original: string
  modified: string
}

export interface WorkspaceChange {
  root: string
  paths: string[]
}
