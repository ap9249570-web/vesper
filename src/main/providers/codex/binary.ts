import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'

const TRIPLES: Record<string, string> = {
  'win32-x64': 'x86_64-pc-windows-msvc',
  'win32-arm64': 'aarch64-pc-windows-msvc',
  'linux-x64': 'x86_64-unknown-linux-musl',
  'linux-arm64': 'aarch64-unknown-linux-musl',
  'darwin-x64': 'x86_64-apple-darwin',
  'darwin-arm64': 'aarch64-apple-darwin'
}

/** The Codex CLI binary shipped in @openai/codex's platform package (unpacked from asar in a packaged app). */
export function codexBinaryPath(): string {
  const key = `${process.platform}-${process.arch}`
  const triple = TRIPLES[key]
  if (!triple) throw new Error(`Codex не поддерживает эту платформу (${key})`)
  const file = process.platform === 'win32' ? 'codex.exe' : 'codex'
  const base = app.isPackaged ? join(process.resourcesPath, 'app.asar.unpacked') : app.getAppPath()
  const candidate = join(base, 'node_modules', '@openai', `codex-${key}`, 'vendor', triple, 'bin', file)
  if (!existsSync(candidate)) throw new Error('Не найден исполняемый файл Codex. Переустанови зависимости (npm ci).')
  return candidate
}
