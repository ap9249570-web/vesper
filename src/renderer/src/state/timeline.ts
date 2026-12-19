import type { AgentEvent, PermissionDecision } from '@shared/agent'

/** What the chat draws. Built only from agent events, in order. */
export type TimelineItem =
  | { kind: 'user'; key: string; text: string }
  | { kind: 'text'; key: string; text: string; final: boolean }
  | {
      kind: 'tool'
      key: string
      name: string
      input: Record<string, unknown>
      subagent: boolean
      result: { content: string; isError: boolean } | null
    }
  | {
      kind: 'permission'
      key: string
      toolName: string
      input: Record<string, unknown>
      title: string | null
      description: string | null
      reason: string | null
      canAlwaysAllow: boolean
      decision: PermissionDecision | null
    }
  | { kind: 'result'; key: string; ok: boolean; subtype: string; durationMs: number; costUsd: number | null; turns: number; errors: string[] }
  | { kind: 'error'; key: string; message: string }

let seq = 0
const nextKey = (p: string): string => `${p}-${++seq}`

export function applyEvent(items: TimelineItem[], event: AgentEvent): TimelineItem[] {
  switch (event.type) {
    case 'user':
      return [...items, { kind: 'user', key: `u-${event.id}`, text: event.text }]

    case 'text_delta': {
      const key = `t-${event.messageId}-${event.index}`
      const i = items.findIndex((it) => it.key === key)
      if (i === -1) return [...items, { kind: 'text', key, text: event.text, final: false }]
      const it = items[i] as Extract<TimelineItem, { kind: 'text' }>
      if (it.final) return items
      return replaceAt(items, i, { ...it, text: it.text + event.text })
    }

    case 'text': {
      const key = `t-${event.messageId}-${event.index}`
      const i = items.findIndex((it) => it.key === key)
      const item: TimelineItem = { kind: 'text', key, text: event.text, final: true }
      if (i !== -1) return replaceAt(items, i, item)
      // Block numbers can differ between the stream and the final message (a thinking block counted in one
      // but not the other). The streamed draft of this same text is then replaced instead of duplicated.
      const prefix = `t-${event.messageId}-`
      const draft = items.findIndex((it) => it.kind === 'text' && !it.final && it.key.startsWith(prefix) && event.text.startsWith(it.text.trimEnd()))
      return draft === -1 ? [...items, item] : replaceAt(items, draft, { ...item, key: items[draft]!.key })
    }

    case 'tool_use': {
      const key = `tool-${event.id}`
      if (items.some((it) => it.key === key)) return items
      return [...items, { kind: 'tool', key, name: event.name, input: event.input, subagent: event.parentId !== null, result: null }]
    }

    case 'tool_result': {
      const i = items.findIndex((it) => it.key === `tool-${event.toolUseId}`)
      if (i === -1) return items
      const it = items[i] as Extract<TimelineItem, { kind: 'tool' }>
      return replaceAt(items, i, { ...it, result: { content: event.content, isError: event.isError } })
    }

    case 'permission_request':
      return [
        ...items,
        {
          kind: 'permission',
          key: `p-${event.requestId}`,
          toolName: event.toolName,
          input: event.input,
          title: event.title,
          description: event.description,
          reason: event.reason,
          canAlwaysAllow: event.canAlwaysAllow,
          decision: null
        }
      ]

    case 'permission_resolved': {
      const i = items.findIndex((it) => it.key === `p-${event.requestId}`)
      if (i === -1) return items
      const it = items[i] as Extract<TimelineItem, { kind: 'permission' }>
      return replaceAt(items, i, { ...it, decision: event.decision })
    }

    case 'result':
      return [...items, { kind: 'result', key: nextKey('r'), ...event }]

    case 'error':
      return [...items, { kind: 'error', key: nextKey('e'), message: event.message }]

    default:
      return items
  }
}

function replaceAt(items: TimelineItem[], i: number, item: TimelineItem): TimelineItem[] {
  const copy = items.slice()
  copy[i] = item
  return copy
}

/** One-line summary of a tool call for the collapsed card. */
export function summarizeTool(name: string, input: Record<string, unknown>): string {
  const s = (k: string): string | null => (typeof input[k] === 'string' ? (input[k] as string) : null)
  switch (name) {
    case 'Bash':
      return s('command') ?? ''
    case 'Read':
    case 'Write':
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return s('file_path') ?? s('notebook_path') ?? ''
    case 'Glob':
    case 'Grep':
      return [s('pattern'), s('path')].filter(Boolean).join(' в ')
    case 'WebFetch':
      return s('url') ?? ''
    case 'WebSearch':
      return s('query') ?? ''
    default:
      return s('description') ?? s('file_path') ?? s('path') ?? ''
  }
}
