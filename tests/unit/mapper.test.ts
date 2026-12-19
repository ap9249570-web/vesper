import { describe, expect, it } from 'vitest'
import { contentToText, mapStoredMessage, StreamMapper } from '../../src/main/providers/claude-code/mapper'

// Message shapes follow the SDK's documented types (sdk.d.ts). Test-only fixtures, never shown in the app.
describe('StreamMapper', () => {
  it('maps init, streamed text, final text, tool calls, tool results and the result', () => {
    const m = new StreamMapper()
    const events = [
      { type: 'system', subtype: 'init', session_id: 's1', model: 'claude-opus-5-5', permissionMode: 'default', cwd: 'C:\\p', claude_code_version: '2.1.300' },
      { type: 'stream_event', parent_tool_use_id: null, event: { type: 'message_start', message: { id: 'msg_1' } } },
      { type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Смотрю ' } } },
      { type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{' } } },
      {
        type: 'assistant',
        uuid: 'a1',
        parent_tool_use_id: null,
        message: { id: 'msg_1', content: [{ type: 'text', text: 'Смотрю файлы' }, { type: 'tool_use', id: 'tu_1', name: 'Bash', input: { command: 'ls' } }] }
      },
      { type: 'user', uuid: 'u1', parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu_1', content: 'a.ts\nb.ts' }] } },
      { type: 'result', subtype: 'success', is_error: false, duration_ms: 1500, total_cost_usd: 0.01, num_turns: 2 }
    ].flatMap((msg) => m.map(msg))

    expect(events).toEqual([
      { type: 'session', sessionId: 's1', model: 'claude-opus-5-5', permissionMode: 'default', cwd: 'C:\\p', agentVersion: '2.1.300' },
      { type: 'text_delta', messageId: 'msg_1', index: 0, text: 'Смотрю ' },
      { type: 'text', messageId: 'msg_1', index: 0, text: 'Смотрю файлы' },
      { type: 'tool_use', id: 'tu_1', name: 'Bash', input: { command: 'ls' }, parentId: null },
      { type: 'tool_result', toolUseId: 'tu_1', content: 'a.ts\nb.ts', isError: false },
      { type: 'result', ok: true, subtype: 'success', durationMs: 1500, costUsd: 0.01, turns: 2, errors: [] }
    ])
  })

  it('reports an auth error from the assistant message', () => {
    const events = new StreamMapper().map({
      type: 'assistant',
      uuid: 'a',
      parent_tool_use_id: null,
      error: 'authentication_failed',
      message: { id: 'm', content: [] }
    })
    expect(events).toEqual([expect.objectContaining({ type: 'error', message: expect.stringContaining('/login') })])
  })

  it('keeps subagent tool calls but hides subagent text', () => {
    const events = new StreamMapper().map({
      type: 'assistant',
      uuid: 'a',
      parent_tool_use_id: 'tu_parent',
      message: { id: 'm', content: [{ type: 'text', text: 'inner' }, { type: 'tool_use', id: 't2', name: 'Read', input: { file_path: 'x' } }] }
    })
    expect(events).toEqual([{ type: 'tool_use', id: 't2', name: 'Read', input: { file_path: 'x' }, parentId: 'tu_parent' }])
  })

  it('marks failed results', () => {
    const [e] = new StreamMapper().map({ type: 'result', subtype: 'error_during_execution', is_error: true, duration_ms: 1, num_turns: 1, errors: ['boom'] })
    expect(e).toMatchObject({ type: 'result', ok: false, errors: ['boom'] })
  })
})

describe('mapStoredMessage', () => {
  it('replays user prompts, assistant text and tool results from a transcript', () => {
    expect(mapStoredMessage({ type: 'user', uuid: 'u', message: { role: 'user', content: 'Почини тесты' } })).toEqual([
      { type: 'user', id: 'u', text: 'Почини тесты' }
    ])
    expect(mapStoredMessage({ type: 'assistant', uuid: 'a', message: { id: 'm', content: [{ type: 'text', text: 'ok' }] } })).toEqual([
      { type: 'text', messageId: 'm', index: 0, text: 'ok' }
    ])
    expect(
      mapStoredMessage({ type: 'user', uuid: 'u2', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: [{ type: 'text', text: 'out' }], is_error: true }] } })
    ).toEqual([{ type: 'tool_result', toolUseId: 't', content: 'out', isError: true }])
  })
})

describe('contentToText', () => {
  it('truncates very long tool output', () => {
    expect(contentToText('x'.repeat(30_000)).length).toBeLessThan(21_000)
  })
})
