import { MATCH_REVIEW_MAIN_NAMESPACE } from '@shared/shards/match-review'

import type { AkariIpcRenderer } from '../ipc'
import type { PiniaMobxUtilsRenderer } from '../pinia-mobx-utils'
import type { SettingUtilsRenderer } from '../setting-utils'

export { MATCH_REVIEW_MAIN_NAMESPACE }

export const MATCH_REVIEW_RENDERER_NAMESPACE = 'match-review-renderer'

export interface MatchReviewRendererContext {
  ipc: AkariIpcRenderer
  piniaMobxUtils: PiniaMobxUtilsRenderer
  settingUtils: SettingUtilsRenderer
}
