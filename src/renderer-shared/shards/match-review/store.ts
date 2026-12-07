import type {
  MatchReviewApiKeyStatus,
  MatchReviewProvider,
  MatchReviewTarget
} from '@shared/shards/match-review'
import { defineStore } from 'pinia'
import { shallowReactive } from 'vue'

export const useMatchReviewStore = defineStore('shard:match-review-renderer', () => {
  const settings = shallowReactive({
    providers: [] as MatchReviewProvider[],
    selectedTargets: [] as MatchReviewTarget[],
    customGuidance: null as string | null,
    additionalInstructions: ''
  })

  const state = shallowReactive({
    apiKeyStatus: {} as Record<string, MatchReviewApiKeyStatus>
  })

  return {
    settings,
    state
  }
})
