import { describe, expect, it } from 'vitest'
import { CodexMapper } from '../../src/main/providers/codex/mapper'

describe('CodexMapper', () => {
  it('maps commands, file changes, messages and turn results to neutral events', () => {
    const m = new CodexMapper()
    m.beginTurn()
    const cmd = { id: 'c1', type: 'command_execution' as const, command: 'ls', aggregated_output: '', status: 'in_progress' as const }
    expect(m.map({ type: 'item.started', item: cmd })).toEqual([{ type: 'tool_use', id: 'c1', name: 'Bash', input: { command: 'ls' }, parentId: null }])
    // A second update for the same item does not repeat the tool card.
    expect(m.map({ type: 'item.updated', item: cmd })).toEqual([])
    expect(m.map({ type: 'item.completed', item: { ...cmd, aggregated_output: 'a.txt', exit_code: 0, status: 'completed' } })).toEqual([
      { type: 'tool_result', toolUseId: 'c1', content: 'a.txt', isError: false }
    ])
    const fc = m.map({ type: 'item.completed', item: { id: 'f1', type: 'file_change', changes: [{ path: 'a.ts', kind: 'update' }], status: 'completed' } })
    expect(fc.map((e) => e.type)).toEqual(['tool_use', 'tool_result'])
    expect(m.map({ type: 'item.completed', item: { id: 'm1', type: 'agent_message', text: 'Готово' } })).toEqual([{ type: 'text', messageId: 'm1', index: 0, text: 'Готово' }])
    const done = m.map({ type: 'turn.completed', usage: { input_tokens: 1, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: 1, reasoning_output_tokens: 0 } })
    expect(done[0]).toMatchObject({ type: 'result', ok: true, costUsd: null })
    expect(m.map({ type: 'turn.failed', error: { message: 'boom' } })[0]).toMatchObject({ type: 'result', ok: false, errors: ['boom'] })
  })

  it('reports a failed command as an error result', () => {
    const m = new CodexMapper()
    const out = m.map({ type: 'item.completed', item: { id: 'c2', type: 'command_execution', command: 'false', aggregated_output: '', exit_code: 1, status: 'completed' } })
    expect(out[1]).toMatchObject({ type: 'tool_result', isError: true })
  })
})

describe('model use-for chips', () => {
  it('reads chips only from phrases in the provider description', async () => {
    const { purposeChips } = await import('../../src/renderer/src/components/model-notes')
    expect(purposeChips('Opus 5.5 · For complex work and everyday tasks')).toEqual(['сложные задачи', 'повседневка'])
    expect(purposeChips('Fast, go-to model for coding and everyday work.')).toEqual(['код', 'повседневка', 'быстро'])
    expect(purposeChips('Something neutral')).toEqual([])
  })
})
