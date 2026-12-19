import { loader } from '@monaco-editor/react'
import * as monaco from 'monaco-editor'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import JsonWorker from 'monaco-editor/language/json/json.worker?worker'
import CssWorker from 'monaco-editor/language/css/css.worker?worker'
import HtmlWorker from 'monaco-editor/language/html/html.worker?worker'
import TsWorker from 'monaco-editor/language/typescript/ts.worker?worker'

// Bundled locally: no CDN, works offline and under the app's CSP.
self.MonacoEnvironment = {
  getWorker(_id: string, label: string): Worker {
    if (label === 'json') return new JsonWorker()
    if (label === 'css' || label === 'scss' || label === 'less') return new CssWorker()
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new HtmlWorker()
    if (label === 'typescript' || label === 'javascript') return new TsWorker()
    return new EditorWorker()
  }
}

monaco.editor.defineTheme('vesper-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '6b6b7b', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'b794f6' },
    { token: 'string', foreground: '9ece6a' },
    { token: 'number', foreground: 'ff9e64' }
  ],
  colors: {
    'editor.background': '#0a0a0c',
    'editor.lineHighlightBackground': '#14141a',
    'editorLineNumber.foreground': '#3b3b48',
    'editorLineNumber.activeForeground': '#8b8b99',
    'editor.selectionBackground': '#8b5cf640',
    'editorCursor.foreground': '#a78bfa',
    'editorWidget.background': '#111116',
    'diffEditor.insertedTextBackground': '#4ade8022',
    'diffEditor.removedTextBackground': '#f8717122'
  }
})

loader.config({ monaco })

const EXT_LANG: Record<string, string> = {
  ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript',
  js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  json: 'json', md: 'markdown', css: 'css', scss: 'scss', less: 'less', html: 'html', htm: 'html',
  py: 'python', rs: 'rust', go: 'go', java: 'java', kt: 'kotlin', cs: 'csharp', cpp: 'cpp', cc: 'cpp',
  c: 'c', h: 'cpp', hpp: 'cpp', rb: 'ruby', php: 'php', sh: 'shell', bash: 'shell', ps1: 'powershell',
  yml: 'yaml', yaml: 'yaml', toml: 'ini', ini: 'ini', xml: 'xml', svg: 'xml', sql: 'sql', swift: 'swift',
  lua: 'lua', dart: 'dart', vue: 'html', svelte: 'html', dockerfile: 'dockerfile'
}

const FENCE_ALIAS: Record<string, string> = { ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript', sh: 'shell', bash: 'shell', zsh: 'shell', ps1: 'powershell', py: 'python', rs: 'rust', yml: 'yaml', md: 'markdown', 'c++': 'cpp', cs: 'csharp' }

// Maps a markdown fence tag (```ts, ```bash) to a Monaco language id.
export function languageForFence(tag: string): string {
  const t = tag.toLowerCase()
  if (FENCE_ALIAS[t]) return FENCE_ALIAS[t]
  return monaco.languages.getLanguages().some((l) => l.id === t) ? t : 'plaintext'
}

export function languageFor(path: string): string {
  const name = path.split('/').pop()?.toLowerCase() ?? ''
  if (name === 'dockerfile') return 'dockerfile'
  const ext = name.includes('.') ? name.split('.').pop()! : ''
  return EXT_LANG[ext] ?? 'plaintext'
}

export const EDITOR_OPTIONS = {
  fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
  fontSize: 13,
  lineHeight: 20,
  minimap: { enabled: false },
  scrollBeyondLastLine: false,
  smoothScrolling: true,
  renderLineHighlight: 'line' as const,
  automaticLayout: true,
  padding: { top: 8 }
}

// Highlights a code snippet with the same tokenizer the editor uses. Returns escaped HTML.
export function colorize(code: string, lang: string): Promise<string> {
  monaco.editor.setTheme('vesper-dark')
  return monaco.editor.colorize(code, lang, { tabSize: 2 })
}
