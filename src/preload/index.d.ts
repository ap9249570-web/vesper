import type { VesperApi } from './index'

declare global {
  interface Window {
    vesper: VesperApi
  }
}
