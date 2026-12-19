import { safeStorage } from 'electron'
import type { StateStore } from '../storage/state'

/** API key handling. The key never crosses IPC back to the renderer. */
export class Secrets {
  constructor(private readonly store: StateStore) {}

  available(): boolean {
    return safeStorage.isEncryptionAvailable()
  }

  hasApiKey(): boolean {
    return this.store.get().encryptedApiKey !== null
  }

  setApiKey(key: string | null): void {
    if (key === null || key.trim() === '') {
      this.store.update({ encryptedApiKey: null })
      return
    }
    if (!this.available()) throw new Error('Шифрование системы недоступно: ключ не будет сохранён в открытом виде.')
    this.store.update({ encryptedApiKey: safeStorage.encryptString(key.trim()).toString('base64') })
  }

  getApiKey(): string | null {
    const enc = this.store.get().encryptedApiKey
    if (!enc) return null
    try {
      return safeStorage.decryptString(Buffer.from(enc, 'base64'))
    } catch {
      return null
    }
  }
}
