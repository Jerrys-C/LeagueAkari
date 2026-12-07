import {
  MATCH_REVIEW_ERROR_CODES,
  type MatchReviewCacheQuery,
  type MatchReviewModelParams,
  type MatchReviewProgress,
  type MatchReviewProvider,
  type MatchReviewRequest,
  type MatchReviewResponse,
  type MatchReviewResult,
  buildMatchReviewMessages,
  extractJsonObject,
  matchReviewResultSchema,
  resolveMatchReviewModelParams,
  toMatchReviewTargetKey
} from '@shared/shards/match-review'
import { isAxiosError } from 'axios'
import { createHash } from 'node:crypto'
import { Readable } from 'node:stream'
import LRUMap from 'quick-lru'

import { AkariIpcError } from '../ipc'
import type { MatchReviewApiKeyLoader } from './api-key-loader'
import {
  type CompletionRequestBody,
  adaptCompletionRequestBody,
  buildCompletionRequestBody
} from './completion-request'
import {
  type CompletionStreamProgress,
  readCompletionStream,
  readErrorBody
} from './completion-stream'
import {
  MATCH_REVIEW_CACHE_MAX_SIZE,
  MATCH_REVIEW_LIST_MODELS_TIMEOUT_MS,
  MATCH_REVIEW_MAX_REQUEST_ADAPTATIONS,
  MATCH_REVIEW_PROGRESS_INTERVAL_MS,
  type MatchReviewMainContext
} from './context'

interface ModelListResponse {
  data?: { id?: string }[]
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

/**
 * 流式请求出错时，响应体是尚未读取的流。读出来以便拿到供应商返回的错误信息
 */
async function materializeErrorBody(error: unknown) {
  const response = isAxiosError(error) ? error.response : undefined

  if (response?.data instanceof Readable) {
    response.data = await readErrorBody(response.data).catch(() => null)
  }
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

  /**
   * 每个模型被接口拒绝过的参数对应的错误信息。之后的请求直接按这些信息调整，避免每次都先失败一次
   */
  private readonly _learnedRejections = new Map<string, string[]>()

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
    const params = resolveMatchReviewModelParams(provider, model)
    const messages = buildMatchReviewMessages(request.input, request.locale, this._promptSettings())
    const promptLength = messages.reduce((sum, message) => sum + message.content.length, 0)

    logger.info(`Match review prompt length: ${promptLength} characters`)

    const content = await this._requestCompletion({
      baseUrl,
      apiKey,
      learnKey: `${provider.id}::${model}`,
      body: buildCompletionRequestBody(model, messages, params),
      params,
      onProgress: this._progressReporter(request.requestId)
    })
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

  private async _requestCompletion(options: {
    baseUrl: string
    apiKey: string | null
    learnKey: string
    body: CompletionRequestBody
    params: MatchReviewModelParams
    onProgress?: (progress: CompletionStreamProgress) => void
  }) {
    const { logger, httpClient } = this._context
    const { baseUrl, apiKey, learnKey, params } = options
    const learned = this._learnedRejections.get(learnKey) ?? []
    let body = options.body

    for (const message of learned) {
      body = adaptCompletionRequestBody(body, message, params)?.body ?? body
    }

    // 超时覆盖整个请求，包括流式读取的过程
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), params.timeoutSeconds * 1000)

    const send = (requestBody: CompletionRequestBody) => {
      return httpClient.post<Readable>(`${baseUrl}/chat/completions`, requestBody, {
        responseType: 'stream',
        signal: controller.signal,
        headers: authHeaders(apiKey)
      })
    }

    try {
      let response: Awaited<ReturnType<typeof send>> | null = null

      for (let attempt = 0; !response; attempt++) {
        try {
          response = await send(body)
        } catch (error) {
          await materializeErrorBody(error)

          // 兼容实现支持的参数各不相同，被拒绝时按错误信息调整参数后重试
          const status = isAxiosError(error) ? error.response?.status : undefined

          if (
            (status !== 400 && status !== 422) ||
            attempt >= MATCH_REVIEW_MAX_REQUEST_ADAPTATIONS
          ) {
            throw error
          }

          const message = describeRequestError(error)
          const adaptation = adaptCompletionRequestBody(body, message, params)

          if (!adaptation) {
            throw error
          }

          logger.warn(`Request rejected (${message}), retrying: ${adaptation.description}`)
          body = adaptation.body
          this._learnedRejections.set(learnKey, [
            ...(this._learnedRejections.get(learnKey) ?? []),
            message
          ])
        }
      }

      const { content, finishReason } = await readCompletionStream(
        response.data,
        options.onProgress
      )

      if (finishReason === 'length') {
        throw new AkariIpcError(
          'The model output was truncated by the output token limit',
          MATCH_REVIEW_ERROR_CODES.outputTruncated
        )
      }

      if (!content.trim()) {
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

      if (controller.signal.aborted) {
        logger.warn(`Match review request timed out after ${params.timeoutSeconds}s`)

        throw new AkariIpcError(
          `Timed out after ${params.timeoutSeconds} seconds`,
          MATCH_REVIEW_ERROR_CODES.timeout
        )
      }

      const message = describeRequestError(error)
      logger.warn(`Match review request failed: ${message}`)

      throw new AkariIpcError(message, MATCH_REVIEW_ERROR_CODES.requestFailed)
    } finally {
      clearTimeout(timer)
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

  /**
   * 进度事件最多每 500 毫秒发送一次
   */
  private _progressReporter(requestId: string | undefined) {
    if (!requestId) {
      return undefined
    }

    let lastSentAt = 0

    return (progress: CompletionStreamProgress) => {
      const now = Date.now()

      if (now - lastSentAt < MATCH_REVIEW_PROGRESS_INTERVAL_MS) {
        return
      }

      lastSentAt = now

      const event: MatchReviewProgress = { requestId, ...progress }
      this._context.ipc.sendEvent(this._context.namespace, 'review-progress', event)
    }
  }

  private _promptSettings() {
    const { customGuidance, additionalInstructions } = this._context.settings

    return { customGuidance, additionalInstructions }
  }

  /**
   * 缓存键包含模型参数与提示词的摘要，修改它们后会重新生成而不是返回旧结果
   */
  private _cacheKey(request: MatchReviewCacheQuery) {
    const provider = this._context.settings.providers.find(
      (p) => p.id === request.target.providerId
    )
    const params = provider ? resolveMatchReviewModelParams(provider, request.target.model) : null
    const fingerprint = createHash('sha1')
      .update(JSON.stringify([params, this._promptSettings()]))
      .digest('hex')
      .slice(0, 12)

    return `${request.gameId}:${request.focusPuuid}:${request.scope}:${request.locale}:${toMatchReviewTargetKey(request.target)}:${fingerprint}`
  }
}
