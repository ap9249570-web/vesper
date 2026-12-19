import { z } from 'zod'

export interface InstalledPlugin {
  id: string
  version: string
  scope: string
  enabled: boolean
}

export interface CatalogPlugin {
  id: string
  name: string
  description: string
  marketplace: string
  version: string | null
  sourceUrl: string | null
}

export interface Marketplace {
  name: string
  source: string
}

export interface PluginsState {
  installed: InstalledPlugin[]
  available: CatalogPlugin[]
  marketplaces: Marketplace[]
}

/** plugin or plugin@marketplace. No leading dash, so it can never be read as a CLI flag. */
export const PluginIdSchema = z.string().regex(/^[A-Za-z0-9_.][\w.-]*(@[\w.-]+)?$/, 'Неверное имя плагина')
/** owner/repo, a git or https URL, or a local path. */
export const MarketplaceSourceSchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine((s) => !s.startsWith('-'), 'Неверный источник')
export const MarketplaceNameSchema = z.string().regex(/^[A-Za-z0-9_.][\w.-]*$/, 'Неверное имя маркетплейса')
