import { MATCH_REVIEW_MAIN_NAMESPACE as SHARED_MATCH_REVIEW_MAIN_NAMESPACE } from '@shared/shards/match-review'
import type { AxiosInstance } from 'axios'

import type { AkariIpcMain } from '../ipc'
import type { AkariLogger } from '../logger-factory'
import type { SetterSettingService } from '../setting-factory/setter-setting-service'
import type { MatchReviewSettings, MatchReviewState } from './state'

export const MATCH_REVIEW_MAIN_NAMESPACE = SHARED_MATCH_REVIEW_MAIN_NAMESPACE

/**
 * API Key 不在设置项 schema 中，避免随设置同步到渲染进程。每个供应商一个存储项
 */
export const MATCH_REVIEW_API_KEY_STORAGE_PREFIX = 'apiKey/'

/**
 * 请求参数被接口拒绝时，最多调整重试的次数
 */
export const MATCH_REVIEW_MAX_REQUEST_ADAPTATIONS = 4

export const MATCH_REVIEW_LIST_MODELS_TIMEOUT_MS = 15_000

export const MATCH_REVIEW_PROGRESS_INTERVAL_MS = 500

export const MATCH_REVIEW_CACHE_MAX_SIZE = 100

export interface MatchReviewMainContext {
  namespace: string
  settings: MatchReviewSettings
  state: MatchReviewState
  settingService: SetterSettingService<MatchReviewSettings>
  logger: AkariLogger
  ipc: AkariIpcMain
  httpClient: AxiosInstance
}
