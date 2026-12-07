import {
  MATCH_REVIEW_ERROR_CODES,
  type MatchReviewCacheQuery,
  type MatchReviewProvider,
  type MatchReviewRequest,
  type MatchReviewResponse,
  type MatchReviewResult,
  extractJsonObject,
  matchReviewResultSchema,
  toMatchReviewTargetKey
} from '@shared/shards/match-review'
import { isAxiosError } from 'axios'
import LRUMap from 'quick-lru'

import { AkariIpcError } from '../ipc'
import type { MatchReviewApiKeyLoader } from './api-key-loader'
import {
  MATCH_REVIEW_CACHE_MAX_SIZE,
  MATCH_REVIEW_LIST_MODELS_TIMEOUT_MS,
  MATCH_REVIEW_REQUEST_TIMEOUT_MS,
  type MatchReviewMainContext
} from './context'
import { type ChatMessage, buildMatchReviewMessages } from './prompt'

interface ModelListResponse {
  data?: { id?: string }[]
}

interface ChatCompletionResponse {
  choices?: { message?: { content?: string | null }; finish_reason?: string | null }[]
}

function normalizeBaseUrl(baseUrl: string) {
  return baseUrl.trim().replace(/\/+$/, '')
}

function describeRequestError(error: unknown) {
  if (isAxiosError(error)) {
    const data = error.response?.data as { error?: { message?: string } | string } | undefined
    const providerMessage = typeof data?.error === 'string' ? data.error : data?.error?.message

    if (error.response) {
      return `HTTP ${error.response.status}${providerMessage ? `: ${providerMessage}` : ''}`
    }

    return error.message
  }

  return error instanceof Error ? error.message : String(error)
}

function authHeaders(apiKey: string | null): Record<string, string> {
  return apiKey ? { Authorization: `Bearer ${apiKey}` } : {}
}

/**
 * 调用 OpenAI 兼容的 Chat Completions 接口生成复盘，并在内存中缓存结果。
 * 每次请求只发送给一个供应商的一个模型，多模型复盘由渲染进程并行发起
 */
export class MatchReviewExecutor {
  private readonly _cache = new LRUMap<string, MatchReviewResponse>({
    maxSize: MATCH_REVIEW_CACHE_MAX_SIZE
  })

  private readonly _pending = new Map<string, Promise<MatchReviewResponse>>()

  constructor(
    private readonly _context: MatchReviewMainContext,
    private readonly _apiKeyLoader: MatchReviewApiKeyLoader
  ) {}

  getCached(request: MatchReviewCacheQuery) {
    const cached = this._cache.get(this._cacheKey(request))

    return cached ? { ...cached, cached: true } : null
  }

  async review(request: MatchReviewRequest): Promise<MatchReviewResponse> {
    const key = this._cacheKey(request)

    if (!request.regenerate) {
      const cached = this.getCached(request)

      if (cached) {
        return cached
      }
    }

    const pending = this._pending.get(key)

    if (pending) {
      return pending
    }

    const job = this._generate(request).finally(() => {
      this._pending.delete(key)
    })

    this._pending.set(key, job)

    return job
  }

  /**
   * 通过 GET /models 获取供应商可用的模型，也用于测试连接
   */
  async listModels(providerId: string) {
    const provider = this._requireProvider(providerId)
    const apiKey = await this._apiKeyLoader.load(provider.id)

    try {
      const response = await this._context.httpClient.get<ModelListResponse>(
        `${normalizeBaseUrl(provider.baseUrl)}/models`,
        { timeout: MATCH_REVIEW_LIST_MODELS_TIMEOUT_MS, headers: authHeaders(apiKey) }
      )

      return (response.data.data ?? [])
        .flatMap((item) => (item.id ? [item.id] : []))
        .toSorted((a, b) => a.localeCompare(b))
    } catch (error) {
      const message = describeRequestError(error)
      this._context.logger.warn(`Listing models of provider ${provider.name} failed: ${message}`)

      throw new AkariIpcError(message, MATCH_REVIEW_ERROR_CODES.requestFailed)
    }
  }

  private _requireProvider(providerId: string): MatchReviewProvider {
    const provider = this._context.settings.providers.find((p) => p.id === providerId)

    if (!provider || !normalizeBaseUrl(provider.baseUrl)) {
      throw new AkariIpcError(
        `Provider ${providerId} is not configured`,
        MATCH_REVIEW_ERROR_CODES.notConfigured
      )
    }

    return provider
  }

  private async _generate(request: MatchReviewRequest): Promise<MatchReviewResponse> {
    const { logger } = this._context
    const provider = this._requireProvider(request.target.providerId)
    const baseUrl = normalizeBaseUrl(provider.baseUrl)
    const model = request.target.model.trim()
    const apiKey = await this._apiKeyLoader.load(provider.id)

    if (!model) {
      throw new AkariIpcError('Model is empty', MATCH_REVIEW_ERROR_CODES.notConfigured)
    }

    const targetIds = new Set(
      request.input.players.filter((p) => p.isReviewTarget).map((p) => p.participantId)
    )

    logger.info(
      `Generating match review for game ${request.gameId}, scope ${request.scope}, targets ${targetIds.size}, provider ${provider.name}, model ${model}`
    )

    const startedAt = Date.now()
    const messages = buildMatchReviewMessages(request.input, request.locale)
    const promptLength = messages.reduce((sum, message) => sum + message.content.length, 0)

    logger.info(`Match review prompt length: ${promptLength} characters`)

    const content = await this._requestCompletion(baseUrl, model, apiKey, messages)
    const allIds = new Set(request.input.players.map((p) => p.participantId))
    const result = this._parseResult(content, targetIds, allIds)

    logger.info(
      `Match review for game ${request.gameId} by ${provider.name}/${model} finished in ${Date.now() - startedAt}ms`
    )

    const response: MatchReviewResponse = {
      gameId: request.gameId,
      focusPuuid: request.focusPuuid,
      scope: request.scope,
      target: request.target,
      providerName: provider.name,
      model,
      createdAt: Date.now(),
      cached: false,
      result
    }

    this._cache.set(this._cacheKey(request), response)

    return response
  }

  private async _requestCompletion(
    baseUrl: string,
    model: string,
    apiKey: string | null,
    messages: ChatMessage[]
  ) {
    const send = (useJsonMode: boolean) => {
      return this._context.httpClient.post<ChatCompletionResponse>(
        `${baseUrl}/chat/completions`,
        {
          model,
          messages,
          temperature: 0.3,
          stream: false,
          ...(useJsonMode ? { response_format: { type: 'json_object' } } : {})
        },
        {
          timeout: MATCH_REVIEW_REQUEST_TIMEOUT_MS,
          headers: authHeaders(apiKey)
        }
      )
    }

    try {
      let response

      try {
        response = await send(true)
      } catch (error) {
        // 部分兼容实现不支持 response_format，去掉后重试一次，依靠提示词约束输出 JSON
        const status = isAxiosError(error) ? error.response?.status : undefined

        if (status !== 400 && status !== 422) {
          throw error
        }

        this._context.logger.warn(`JSON mode rejected with HTTP ${status}, retrying without it`)
        response = await send(false)
      }

      const choice = response.data.choices?.[0]
      const content = choice?.message?.content

      if (choice?.finish_reason === 'length') {
        throw new AkariIpcError(
          'The model output was truncated by the output token limit',
          MATCH_REVIEW_ERROR_CODES.outputTruncated
        )
      }

      if (!content) {
        throw new AkariIpcError(
          'The model returned an empty response',
          MATCH_REVIEW_ERROR_CODES.invalidResponse
        )
      }

      return content
    } catch (error) {
      if (error instanceof AkariIpcError) {
        throw error
      }

      const message = describeRequestError(error)
      this._context.logger.warn(`Match review request failed: ${message}`)

      throw new AkariIpcError(message, MATCH_REVIEW_ERROR_CODES.requestFailed)
    }
  }

  private _parseResult(
    content: string,
    targetIds: Set<number>,
    allIds: Set<number>
  ): MatchReviewResult {
    let result: MatchReviewResult

    try {
      result = matchReviewResultSchema.parse(extractJsonObject(content))
    } catch (error) {
      this._context.logger.warn('Failed to parse match review output', error)

      throw new AkariIpcError(
        'The model output could not be parsed',
        MATCH_REVIEW_ERROR_CODES.invalidResponse
      )
    }

    // 只保留实际请求复盘的玩家，并去除重复项
    const seen = new Set<number>()
    const players = result.players.filter((player) => {
      if (!targetIds.has(player.participantId) || seen.has(player.participantId)) {
        return false
      }

      seen.add(player.participantId)
      return true
    })

    if (players.length === 0) {
      throw new AkariIpcError(
        'The model output did not contain any reviewed player',
        MATCH_REVIEW_ERROR_CODES.invalidResponse
      )
    }

    return {
      ...result,
      keyMoments: result.keyMoments
        .map((moment) => ({
          ...moment,
          responsibleIds: moment.responsibleIds.filter((id) => allIds.has(id))
        }))
        .toSorted((a, b) => a.minute - b.minute),
      players
    }
  }

  private _cacheKey(request: MatchReviewCacheQuery) {
    return `${request.gameId}:${request.focusPuuid}:${request.scope}:${request.locale}:${toMatchReviewTargetKey(request.target)}`
  }
}
