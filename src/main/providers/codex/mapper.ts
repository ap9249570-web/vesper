import type { ThreadEvent, ThreadItem } from '@openai/codex-sdk'
import type { AgentEvent } from '@shared/agent'

const OUT_LIMIT = 20_000
const clip = (s: string): string => (s.length > OUT_LIMIT ? `${s.slice(0, OUT_LIMIT)}\n…` : s)

/** Maps Codex thread events to Vesper's provider-neutral events. */
export class CodexMapper {
  private started = new Set<string>()
  private turnStart = Date.now()

  beginTurn(): void {
    this.turnStart = Date.now()
  }

  map(e: ThreadEvent): AgentEvent[] {
    switch (e.type) {
      case 'item.started':
      case 'item.updated':
        return this.toolStart(e.item)
      case 'item.completed':
        return this.completed(e.item)
      case 'turn.completed':
        return [{ type: 'result', ok: true, subtype: 'success', durationMs: Date.now() - this.turnStart, costUsd: null, turns: 1, errors: [] }]
      case 'turn.failed':
        return [{ type: 'result', ok: false, subtype: 'error', durationMs: Date.now() - this.turnStart, costUsd: null, turns: 1, errors: [e.error.message] }]
      case 'error':
        return [{ type: 'error', message: e.message }]
      default:
        return []
    }
  }

  private toolUse(item: ThreadItem): AgentEvent | null {
    switch (item.type) {
      case 'command_execution':
        return { type: 'tool_use', id: item.id, name: 'Bash', input: { command: item.command }, parentId: null }
      case 'file_change':
        return { type: 'tool_use', id: item.id, name: 'Edit', input: { files: item.changes.map((c) => `${c.kind} ${c.path}`).join(', ') }, parentId: null }
      case 'mcp_tool_call':
        return { type: 'tool_use', id: item.id, name: `mcp:${item.server}/${item.tool}`, input: (item.arguments ?? {}) as Record<string, unknown>, parentId: null }
      case 'web_search':
        return { type: 'tool_use', id: item.id, name: 'WebSearch', input: { query: item.query }, parentId: null }
      default:
        return null
    }
  }

  private toolStart(item: ThreadItem): AgentEvent[] {
    if (this.started.has(item.id)) return []
    const use = this.toolUse(item)
    if (!use) return []
    this.started.add(item.id)
    return [use]
  }

  private completed(item: ThreadItem): AgentEvent[] {
    if (item.type === 'agent_message') return item.text.trim() ? [{ type: 'text', messageId: item.id, index: 0, text: item.text }] : []
    if (item.type === 'error') return [{ type: 'error', message: item.message }]
    const out = this.toolStart(item)
    switch (item.type) {
      case 'command_execution':
        out.push({ type: 'tool_result', toolUseId: item.id, content: clip(item.aggregated_output), isError: item.status === 'failed' || (item.exit_code ?? 0) !== 0 })
        break
      case 'file_change':
        out.push({ type: 'tool_result', toolUseId: item.id, content: item.changes.map((c) => `${c.kind} ${c.path}`).join('\n'), isError: item.status === 'failed' })
        break
      case 'mcp_tool_call':
        out.push({ type: 'tool_result', toolUseId: item.id, content: clip(item.error?.message ?? JSON.stringify(item.result?.content ?? '')), isError: item.status === 'failed' })
        break
      case 'web_search':
        out.push({ type: 'tool_result', toolUseId: item.id, content: '', isError: false })
        break
    }
    return out
  }
}
