import { execFile } from 'node:child_process'
import { rm } from 'node:fs/promises'
import type { GitDiff, GitStatus } from '@shared/workspace'
import { readProjectFile, resolveInside } from './files'

function git(root: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd: root, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(new Error(String(stderr || err.message).trim()))
      else resolve(String(stdout))
    })
  })
}

/** Parses `git status --porcelain=v1 -z`. Renames carry the old path as an extra NUL field. */
export function parsePorcelain(out: string): GitStatus['files'] {
  const parts = out.split('\0')
  const files: GitStatus['files'] = []
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]
    if (!entry || entry.length < 4) continue
    const code = entry.slice(0, 2)
    files.push({ code, path: entry.slice(3) })
    if (code[0] === 'R' || code[0] === 'C') i++
  }
  return files
}

export async function gitStatus(root: string): Promise<GitStatus> {
  try {
    await git(root, ['rev-parse', '--is-inside-work-tree'])
  } catch {
    return { isRepo: false, branch: null, files: [] }
  }
  const [out, branch] = await Promise.all([
    git(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all']),
    git(root, ['branch', '--show-current']).catch(() => '')
  ])
  return { isRepo: true, branch: branch.trim() || null, files: parsePorcelain(out) }
}

export async function gitDiff(root: string, rel: string): Promise<GitDiff> {
  resolveInside(root, rel)
  const original = await git(root, ['show', `HEAD:${rel}`]).catch(() => '')
  const modified = await readProjectFile(root, rel)
    .then((f) => (f.editable ? f.content : `(${f.reason})`))
    .catch(() => '')
  return { path: rel, original, modified }
}

/** Returns the file to its last committed state; an untracked file is deleted. */
export async function gitRestore(root: string, rel: string): Promise<void> {
  const abs = resolveInside(root, rel)
  const tracked = await git(root, ['ls-files', '--error-unmatch', '--', rel]).then(() => true, () => false)
  const inHead = await git(root, ['cat-file', '-e', `HEAD:${rel}`]).then(() => true, () => false)
  if (inHead) {
    await git(root, ['restore', '--source=HEAD', '--staged', '--worktree', '--', rel])
  } else {
    if (tracked) await git(root, ['rm', '--cached', '--quiet', '--', rel])
    await rm(abs, { force: true })
  }
}
