import { type InjectionKey, inject, provide } from 'vue'

import type { MatchReviewRenderer } from './index'

const MatchReviewInjectionKey: InjectionKey<MatchReviewRenderer> = Symbol('MatchReview')

/**
 * 对局卡片在多个窗口与 Storybook 中复用。只有注册了 MatchReviewRenderer 的窗口才提供 AI 复盘能力
 */
export function provideMatchReview(matchReview: MatchReviewRenderer) {
  provide(MatchReviewInjectionKey, matchReview)
}

export function useOptionalMatchReview() {
  return inject(MatchReviewInjectionKey, null)
}
