import { IAkariShardInitDispose, Shard } from '@shared/akari-shard'
import {
  DEFAULT_MATCH_REVIEW_GUIDANCE,
  filterValidMatchReviewTargets,
  matchReviewProvidersSchema,
  matchReviewTargetsSchema,
  normalizeMatchReviewProviders
} from '@shared/shards/match-review'
import { z } from 'zod'

import { AkariIpcMain } from '../ipc'
import { type AkariLogger, LoggerFactoryMain } from '../logger-factory'
import { MobxUtilsMain } from '../mobx-utils'
import { NetworkMain } from '../network'
import { SettingFactoryMain } from '../setting-factory'
import type { SetterSettingService } from '../setting-factory/setter-setting-service'
import { MatchReviewApiKeyLoader } from './api-key-loader'
import { MATCH_REVIEW_MAIN_NAMESPACE, type MatchReviewMainContext } from './context'
import { MatchReviewIpcHandlers } from './ipc-handlers'
import { MatchReviewExecutor } from './review-executor'
import { MatchReviewSettings, MatchReviewState } from './state'

/**
 * 对局 AI 复盘：调用用户配置的 OpenAI 兼容接口，对指定对局生成评分与总结
 */
@Shard(MatchReviewMain.id)
export class MatchReviewMain implements IAkariShardInitDispose {
  static id = MATCH_REVIEW_MAIN_NAMESPACE

  public readonly settings = new MatchReviewSettings()
  public readonly state = new MatchReviewState()

  private readonly _logger: AkariLogger
  private readonly _settingService: SetterSettingService<MatchReviewSettings>
  private readonly _context: MatchReviewMainContext
  private readonly _apiKeyLoader: MatchReviewApiKeyLoader
  private readonly _executor: MatchReviewExecutor
  private readonly _ipcHandlers: MatchReviewIpcHandlers

  constructor(
    ipc: AkariIpcMain,
    loggerFactory: LoggerFactoryMain,
    settingFactory: SettingFactoryMain,
    network: NetworkMain,
    private readonly _mobxUtils: MobxUtilsMain
  ) {
    this._logger = loggerFactory.create(MatchReviewMain.id)
    this._settingService = settingFactory.register(
      MatchReviewMain.id,
      {
        providers: {
          default: this.settings.providers,
          schema: matchReviewProvidersSchema,
          transform: ({ value }) => normalizeMatchReviewProviders(value),
          sideEffect: ({ oldValue, value }) => this._removeOrphanApiKeys(oldValue, value)
        },
        selectedTargets: {
          default: this.settings.selectedTargets,
          schema: matchReviewTargetsSchema,
          transform: ({ value }) => filterValidMatchReviewTargets(value, this.settings.providers)
        },
        customGuidance: {
          default: this.settings.customGuidance,
          schema: z.string().nullable(),
          // 清空或与内置版本相同时视为未自定义，之后内置版本更新也能生效
          transform: ({ value }) => {
            const trimmed = value?.trim()

            return trimmed && trimmed !== DEFAULT_MATCH_REVIEW_GUIDANCE ? trimmed : null
          }
        },
        additionalInstructions: {
          default: this.settings.additionalInstructions,
          schema: z.string(),
          transform: ({ value }) => value.trim()
        }
      },
      this.settings
    )

    this._context = {
      namespace: MatchReviewMain.id,
      settings: this.settings,
      state: this.state,
      settingService: this._settingService,
      logger: this._logger,
      ipc,
      httpClient: network.createAxiosClient()
    }

    this._apiKeyLoader = new MatchReviewApiKeyLoader(this._context)
    this._executor = new MatchReviewExecutor(this._context, this._apiKeyLoader)
    this._ipcHandlers = new MatchReviewIpcHandlers(
      this._context,
      this._apiKeyLoader,
      this._executor
    )
  }

  async onInit() {
    await this._settingService.applyToState()
    await this._apiKeyLoader.refreshStatus()

    this._mobxUtils.propSync(MatchReviewMain.id, 'settings', this.settings, [
      'providers',
      'selectedTargets',
      'customGuidance',
      'additionalInstructions'
    ])
    this._mobxUtils.propSync(MatchReviewMain.id, 'state', this.state, ['apiKeyStatus'])

    this._ipcHandlers.register()
  }

  /**
   * 删除供应商时，一并删除它的 API Key
   */
  private async _removeOrphanApiKeys(
    oldProviders: MatchReviewSettings['providers'],
    newProviders: MatchReviewSettings['providers']
  ) {
    const remaining = new Set(newProviders.map((p) => p.id))

    for (const provider of oldProviders) {
      if (!remaining.has(provider.id)) {
        await this._apiKeyLoader.remove(provider.id)
      }
    }
  }
}
