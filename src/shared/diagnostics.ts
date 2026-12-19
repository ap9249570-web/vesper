import { z } from 'zod'

/** One environment check. `status` is the real outcome of running the tool, never assumed. */
export const CheckResultSchema = z.object({
  id: z.enum(['node', 'git', 'claude']),
  label: z.string(),
  status: z.enum(['ok', 'missing', 'error']),
  version: z.string().nullable(),
  detail: z.string(),
  hint: z.string().nullable()
})
export type CheckResult = z.infer<typeof CheckResultSchema>

export const DiagnosticsReportSchema = z.object({
  platform: z.string(),
  arch: z.string(),
  appVersion: z.string(),
  electronVersion: z.string(),
  checkedAt: z.string(),
  checks: z.array(CheckResultSchema),
  /** Only whether the variable is set. The key itself never leaves the main process. */
  anthropicApiKeyInEnv: z.boolean()
})
export type DiagnosticsReport = z.infer<typeof DiagnosticsReportSchema>

/** Pulls the first semver-looking token out of a tool's `--version` output. */
export function parseVersion(output: string): string | null {
  const match = output.match(/\d+\.\d+\.\d+(?:[-+][\w.-]+)?/)
  return match ? match[0] : null
}
