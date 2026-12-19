import { describe, expect, it } from 'vitest'
import type { AgentEvent } from '@shared/agent'
import { applyEvent, summarizeTool, type TimelineItem } from '../../src/renderer/src/state/timeline'

const run = (events: AgentEvent[]): TimelineItem[] => events.reduce(applyEvent, [] as TimelineItem[])

describe('timeline', () => {
  it('accumulates deltas and replaces them with the final text', () => {
    const items = run([
      { type: 'text_delta', messageId: 'm', index: 0, text: 'При' },
      { type: 'text_delta', messageId: 'm', index: 0, text: 'вет' }
    ])
    expect(items).toEqual([{ kind: 'text', key: 't-m-0', text: 'Привет', final: false }])
    const final = applyEvent(items, { type: 'text', messageId: 'm', index: 0, text: 'Привет!' })
    expect(final).toEqual([{ kind: 'text', key: 't-m-0', text: 'Привет!', final: true }])
  })

  it('attaches tool results to their call and records permission decisions', () => {
    const items = run([
      { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test' }, parentId: null },
      { type: 'permission_request', requestId: 'r1', toolName: 'Bash', input: { command: 'npm test' }, title: null, description: null, reason: null, canAlwaysAllow: true },
      { type: 'permission_resolved', requestId: 'r1', decision: 'allow' },
      { type: 'tool_result', toolUseId: 't1', content: 'ok', isError: false }
    ])
    expect(items[0]).toMatchObject({ kind: 'tool', result: { content: 'ok', isError: false } })
    expect(items[1]).toMatchObject({ kind: 'permission', decision: 'allow' })
  })

  it('summarizes common tools', () => {
    expect(summarizeTool('Bash', { command: 'git status' })).toBe('git status')
    expect(summarizeTool('Edit', { file_path: 'src/a.ts' })).toBe('src/a.ts')
    expect(summarizeTool('Grep', { pattern: 'TODO', path: 'src' })).toBe('TODO в src')
  })
})

describe('timeline: stream and final message with different block numbers', () => {
  it('replaces the streamed draft instead of showing the text twice', () => {
    let items: TimelineItem[] = []
    items = applyEvent(items, { type: 'text_delta', messageId: 'm1', index: 1, text: 'При' })
    items = applyEvent(items, { type: 'text_delta', messageId: 'm1', index: 1, text: 'вет' })
    items = applyEvent(items, { type: 'text', messageId: 'm1', index: 0, text: 'Привет' })
    expect(items.filter((i) => i.kind === 'text')).toEqual([{ kind: 'text', key: 't-m1-1', text: 'Привет', final: true }])
  })
})
