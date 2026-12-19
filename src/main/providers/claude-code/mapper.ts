import type { AgentEvent } from '@shared/agent'

/**
 * Maps Claude Agent SDK messages to Vesper events. Kept free of SDK runtime imports
 * so it can be unit-tested; it reads only the fields documented in the SDK types.
 */

const MAX_RESULT_CHARS = 20_000

type Block = { type?: string; [k: string]: unknown }

export function contentToText(content: unknown): string {
  if (typeof content === 'string') return truncate(content)
  if (Array.isArray(content)) {
    const parts = (content as Block[]).map((b) => {
      if (b?.type === 'text' && typeof b.text === 'string') return b.text
      if (b?.type === 'image') return '[изображение]'
      return ''
    })
    return truncate(parts.filter(Boolean).join('\n'))
  }
  return ''
}

function truncate(s: string): string {
  return s.length > MAX_RESULT_CHARS ? `${s.slice(0, MAX_RESULT_CHARS)}\n… (обрезано, ${s.length} символов)` : s
}

/** Assistant content blocks → text and tool_use events. */
export function mapAssistantContent(messageId: string, content: unknown, parentId: string | null): AgentEvent[] {
  if (!Array.isArray(content)) return []
  const events: AgentEvent[] = []
  ;(content as Block[]).forEach((b, index) => {
    if (b.type === 'text' && typeof b.text === 'string' && parentId === null) {
      events.push({ type: 'text', messageId, index, text: b.text })
    } else if (b.type === 'tool_use' && typeof b.id === 'string' && typeof b.name === 'string') {
      events.push({
        type: 'tool_use',
        id: b.id,
        name: b.name,
        input: (b.input as Record<string, unknown>) ?? {},
        parentId
      })
    }
  })
  return events
}

/** User content: plain text → user event, tool_result blocks → tool_result events. */
export function mapUserContent(id: string, content: unknown): AgentEvent[] {
  if (typeof content === 'string') return content.trim() ? [{ type: 'user', id, text: content }] : []
  if (!Array.isArray(content)) return []
  const events: AgentEvent[] = []
  const texts: string[] = []
  for (const b of content as Block[]) {
    if (b.type === 'tool_result' && typeof b.tool_use_id === 'string') {
      events.push({
        type: 'tool_result',
        toolUseId: b.tool_use_id,
        content: contentToText(b.content),
        isError: b.is_error === true
      })
    } else if (b.type === 'text' && typeof b.text === 'string') {
      texts.push(b.text)
    }
  }
  if (texts.length) events.unshift({ type: 'user', id, text: texts.join('\n') })
  return events
}

type AnyMsg = { type: string; subtype?: string; [k: string]: unknown }

/** Stateful mapper for a live stream: tracks which assistant message the deltas belong to. */
export class StreamMapper {
  private currentMessageId: string | null = null

  map(msg: AnyMsg): AgentEvent[] {
    switch (msg.type) {
      case 'system':
        if (msg.subtype === 'init') {
          return [
            {
              type: 'session',
              sessionId: String(msg.session_id ?? ''),
              model: String(msg.model ?? ''),
              permissionMode: String(msg.permissionMode ?? ''),
              cwd: String(msg.cwd ?? ''),
              agentVersion: String(msg.claude_code_version ?? '')
            }
          ]
        }
        return []

      case 'stream_event': {
        if (msg.parent_tool_use_id) return []
        const ev = msg.event as { type: string; index?: number; message?: { id?: string }; delta?: Block }
        if (ev.type === 'message_start') {
          this.currentMessageId = ev.message?.id ?? null
          return []
        }
        if (
          ev.type === 'content_block_delta' &&
          ev.delta?.type === 'text_delta' &&
          typeof ev.delta.text === 'string' &&
          this.currentMessageId
        ) {
          return [{ type: 'text_delta', messageId: this.currentMessageId, index: ev.index ?? 0, text: ev.delta.text }]
        }
        return []
      }

      case 'assistant': {
        const message = msg.message as { id?: string; content?: unknown }
        const events = mapAssistantContent(
          message.id ?? String(msg.uuid),
          message.content,
          (msg.parent_tool_use_id as string | null) ?? null
        )
        const error = msg.error as string | undefined
        if (error) events.push({ type: 'error', message: describeAssistantError(error) })
        return events
      }

      case 'user': {
        // The SDK echoes tool results back as user messages; our own prompts are emitted by the runtime.
        const message = msg.message as { content?: unknown }
        return mapUserContent(String(msg.uuid ?? ''), message.content).filter((e) => e.type === 'tool_result')
      }

      case 'result': {
        const ok = msg.subtype === 'success' && msg.is_error !== true
        return [
          {
            type: 'result',
            ok,
            subtype: String(msg.subtype),
            durationMs: Number(msg.duration_ms ?? 0),
            costUsd: typeof msg.total_cost_usd === 'number' ? msg.total_cost_usd : null,
            turns: Number(msg.num_turns ?? 0),
            errors: Array.isArray(msg.errors) ? (msg.errors as unknown[]).map(String) : []
          }
        ]
      }

      default:
        return []
    }
  }
}

export function describeAssistantError(code: string): string {
  switch (code) {
    case 'authentication_failed':
      return 'Нет авторизации. Войди в Claude Code (`claude`, затем `/login`) или задай API-ключ в настройках.'
    case 'billing_error':
      return 'Ошибка оплаты на стороне Anthropic. Проверь подписку или баланс API.'
    case 'rate_limit':
      return 'Достигнут лимит запросов. Подожди и попробуй снова.'
    default:
      return `Ошибка агента: ${code}`
  }
}

/** Replays a stored transcript (getSessionMessages) as events. */
export function mapStoredMessage(m: { type: string; uuid: string; message: unknown; parent_tool_use_id?: string | null }): AgentEvent[] {
  if (m.parent_tool_use_id) return []
  const message = (m.message ?? {}) as { id?: string; content?: unknown }
  if (m.type === 'assistant') return mapAssistantContent(message.id ?? m.uuid, message.content, null)
  if (m.type === 'user') return mapUserContent(m.uuid, message.content)
  return []
}
