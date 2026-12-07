import type {
  MatchReviewApiKeyStatus,
  MatchReviewProvider,
  MatchReviewTarget
} from '@shared/shards/match-review'
import { makeAutoObservable, observableRef } from 'mobx'

export class MatchReviewSettings {
  /**
   * 已配置的 OpenAI 兼容供应商
   */
  providers: MatchReviewProvider[] = []

  /**
   * 复盘时默认选中的发送目标，记住上一次的选择
   */
  selectedTargets: MatchReviewTarget[] = []

  constructor() {
    makeAutoObservable(this, {
      providers: observableRef,
      selectedTargets: observableRef
    })
  }
}

export class MatchReviewState {
  /**
   * API Key 本身不会同步到渲染进程，只同步每个供应商是否已配置
   */
  apiKeyStatus: Record<string, MatchReviewApiKeyStatus> = {}

  setApiKeyStatus(apiKeyStatus: Record<string, MatchReviewApiKeyStatus>) {
    this.apiKeyStatus = apiKeyStatus
  }

  constructor() {
    makeAutoObservable(this, {
      apiKeyStatus: observableRef
    })
  }
}
