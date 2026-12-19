import { z } from 'zod'

export interface McpServerInfo {
  name: string
  status: 'connected' | 'failed' | 'needs-auth' | 'pending' | 'disabled'
  scope: string | null
  source: string | null
  error: string | null
  target: string
  tools: { name: string; description: string }[]
}

export interface McpPreset {
  id: string
  title: string
  description: string
  requires: string | null
  warning: string | null
}

export interface McpState {
  servers: McpServerInfo[]
  presets: McpPreset[]
}

export const McpNameSchema = z.string().regex(/^[A-Za-z0-9_][\w.-]{0,63}$/, 'Имя: латиница, цифры, точка, дефис, подчёркивание')

export const McpCustomSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('stdio'), name: McpNameSchema, command: z.string().trim().min(1).max(2000) }),
  z.object({ type: z.literal('http'), name: McpNameSchema, url: z.string().trim().url().regex(/^https?:\/\//) })
])
export type McpCustom = z.infer<typeof McpCustomSchema>
