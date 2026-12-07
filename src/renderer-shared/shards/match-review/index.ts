import { Dep, IAkariShardInitDispose, Shard } from '@shared/akari-shard'
import type {
  MatchReviewCacheQuery,
  MatchReviewProvider,
  MatchReviewRequest,
  MatchReviewResponse,
  MatchReviewTarget
} from '@shared/shards/match-review'

import { AkariIpcRenderer } from '../ipc'
import { PiniaMobxUtilsRenderer } from '../pinia-mobx-utils'
import { SettingUtilsRenderer } from '../setting-utils'
import {
  MATCH_REVIEW_MAIN_NAMESPACE,
  MATCH_REVIEW_RENDERER_NAMESPACE,
  type MatchReviewRendererContext
} from './context'
import { useMatchReviewStore } from './store'

export { provideMatchReview, useOptionalMatchReview } from './injection'

@Shard(MatchReviewRenderer.id)
export class MatchReviewRenderer implements IAkariShardInitDispose {
  static id = MATCH_REVIEW_RENDERER_NAMESPACE

  private readonly _context: MatchReviewRendererContext

  constructor(
    @Dep(AkariIpcRenderer) ipc: AkariIpcRenderer,
    @Dep(PiniaMobxUtilsRenderer) piniaMobxUtils: PiniaMobxUtilsRenderer,
    @Dep(SettingUtilsRenderer) settingUtils: SettingUtilsRenderer
  ) {
    this._context = { ipc, piniaMobxUtils, settingUtils }
  }

  async onInit() {
    const store = useMatchReviewStore()

    await this._context.piniaMobxUtils.sync(MATCH_REVIEW_MAIN_NAMESPACE, 'settings', store.settings)
    await this._context.piniaMobxUtils.sync(MATCH_REVIEW_MAIN_NAMESPACE, 'state', store.state)
  }

  setProviders(providers: MatchReviewProvider[]) {
    return this._context.settingUtils.set(MATCH_REVIEW_MAIN_NAMESPACE, 'providers', providers)
  }

  setSelectedTargets(targets: MatchReviewTarget[]) {
    return this._context.settingUtils.set(MATCH_REVIEW_MAIN_NAMESPACE, 'selectedTargets', targets)
  }

  setApiKey(providerId: string, apiKey: string | null): Promise<void> {
    return this._context.ipc.call(MATCH_REVIEW_MAIN_NAMESPACE, 'setApiKey', providerId, apiKey)
  }

  listModels(providerId: string): Promise<string[]> {
    return this._context.ipc.call(MATCH_REVIEW_MAIN_NAMESPACE, 'listModels', providerId)
  }

  getCachedReview(query: MatchReviewCacheQuery): Promise<MatchReviewResponse | null> {
    return this._context.ipc.call(MATCH_REVIEW_MAIN_NAMESPACE, 'getCachedReview', query)
  }

  review(request: MatchReviewRequest): Promise<MatchReviewResponse> {
    return this._context.ipc.call(MATCH_REVIEW_MAIN_NAMESPACE, 'review', request)
  }
}
