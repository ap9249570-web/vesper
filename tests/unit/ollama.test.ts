import { describe, expect, it } from 'vitest'
import { numCtx, ollamaAgentEnv } from '../../src/main/providers/ollama'

describe('ollama', () => {
  it('reads num_ctx from /api/show parameters', () => {
    expect(numCtx('num_ctx                        65536\nstop "<|im_end|>"')).toBe(65536)
    expect(numCtx('stop "<|im_end|>"')).toBeNull()
    expect(numCtx(undefined)).toBeNull()
  })
  it('points every model alias the agent might use at the chosen local model', () => {
    const env = ollamaAgentEnv({ ANTHROPIC_API_KEY: 'sk-real', PATH: '/bin' }, 'my-ai:latest')
    expect(env.ANTHROPIC_API_KEY).toBe('')
    expect(env.ANTHROPIC_AUTH_TOKEN).toBe('ollama')
    expect(env.ANTHROPIC_BASE_URL).toBe('http://127.0.0.1:11434')
    for (const k of ['ANTHROPIC_DEFAULT_OPUS_MODEL', 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'ANTHROPIC_SMALL_FAST_MODEL', 'CLAUDE_CODE_SUBAGENT_MODEL']) {
      expect(env[k]).toBe('my-ai:latest')
    }
    expect(env.PATH).toBe('/bin')
  })
})
