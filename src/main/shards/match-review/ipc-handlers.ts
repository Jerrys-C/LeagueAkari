import type { MatchReviewCacheQuery, MatchReviewRequest } from '@shared/shards/match-review'

import type { MatchReviewApiKeyLoader } from './api-key-loader'
import type { MatchReviewMainContext } from './context'
import type { MatchReviewExecutor } from './review-executor'

export class MatchReviewIpcHandlers {
  constructor(
    private readonly _context: MatchReviewMainContext,
    private readonly _apiKeyLoader: MatchReviewApiKeyLoader,
    private readonly _executor: MatchReviewExecutor
  ) {}

  register() {
    const { ipc, namespace } = this._context

    ipc.onCall(namespace, 'setApiKey', (_, providerId: string, apiKey: string | null) => {
      return this._apiKeyLoader.save(providerId, apiKey)
    })

    ipc.onCall(namespace, 'listModels', (_, providerId: string) => {
      return this._executor.listModels(providerId)
    })

    ipc.onCall(namespace, 'getCachedReview', (_, query: MatchReviewCacheQuery) => {
      return this._executor.getCached(query)
    })

    ipc.onCall(namespace, 'review', (_, request: MatchReviewRequest) => {
      return this._executor.review(request)
    })
  }
}
