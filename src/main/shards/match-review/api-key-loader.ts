import type { MatchReviewApiKeyStatus } from '@shared/shards/match-review'
import { safeStorage } from 'electron'

import { MATCH_REVIEW_API_KEY_STORAGE_PREFIX, type MatchReviewMainContext } from './context'

interface StoredApiKey {
  encrypted: boolean
  data: string
}

function isStoredApiKey(value: unknown): value is StoredApiKey {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as StoredApiKey).encrypted === 'boolean' &&
    typeof (value as StoredApiKey).data === 'string'
  )
}

function storageKey(providerId: string) {
  return `${MATCH_REVIEW_API_KEY_STORAGE_PREFIX}${providerId}`
}

/**
 * 负责各供应商 API Key 的读写。优先使用系统凭据（safeStorage）加密保存，
 * 系统不支持加密时（如部分 Linux 桌面环境）退回到明文保存并通过状态告知渲染进程
 */
export class MatchReviewApiKeyLoader {
  constructor(private readonly _context: MatchReviewMainContext) {}

  async refreshStatus() {
    const status: Record<string, MatchReviewApiKeyStatus> = {}

    for (const provider of this._context.settings.providers) {
      const stored = await this._readStored(provider.id)

      status[provider.id] = {
        hasApiKey: Boolean(stored),
        encrypted: stored?.encrypted ?? false
      }
    }

    this._context.state.setApiKeyStatus(status)
  }

  async load(providerId: string): Promise<string | null> {
    const stored = await this._readStored(providerId)

    if (!stored) {
      return null
    }

    if (!stored.encrypted) {
      return stored.data
    }

    try {
      return safeStorage.decryptString(Buffer.from(stored.data, 'base64'))
    } catch (error) {
      this._context.logger.warn(`Failed to decrypt the API key of provider ${providerId}`, error)
      return null
    }
  }

  async save(providerId: string, apiKey: string | null) {
    const { settingService, logger } = this._context
    const trimmed = apiKey?.trim()

    if (!trimmed) {
      await this.remove(providerId)
      return
    }

    const encrypted = safeStorage.isEncryptionAvailable()
    const stored: StoredApiKey = encrypted
      ? { encrypted, data: safeStorage.encryptString(trimmed).toString('base64') }
      : { encrypted, data: trimmed }

    await settingService._saveToStorage(storageKey(providerId), stored)
    await this.refreshStatus()
    logger.info(`API key of provider ${providerId} saved, encrypted: ${encrypted}`)
  }

  async remove(providerId: string) {
    await this._context.settingService._removeFromStorage(storageKey(providerId))
    await this.refreshStatus()
    this._context.logger.info(`API key of provider ${providerId} removed`)
  }

  private async _readStored(providerId: string) {
    const value = await this._context.settingService._getFromStorage<unknown>(
      storageKey(providerId)
    )

    return isStoredApiKey(value) && value.data ? value : null
  }
}
