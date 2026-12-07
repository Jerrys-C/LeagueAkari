import type { MatchReviewChatMessage, MatchReviewModelParams } from '@shared/shards/match-review'

export type CompletionRequestBody = Record<string, unknown>

/**
 * 按模型参数构造 Chat Completions 请求体。值为 null 的参数不发送，额外参数最后合并、可覆盖前面的值
 */
export function buildCompletionRequestBody(
  model: string,
  messages: MatchReviewChatMessage[],
  params: MatchReviewModelParams
): CompletionRequestBody {
  const body: CompletionRequestBody = { model, messages, stream: params.stream }

  if (params.temperature !== null) {
    body.temperature = params.temperature
  }

  if (params.maxTokens !== null) {
    body.max_tokens = params.maxTokens
  }

  if (params.reasoningEffort !== null) {
    body.reasoning_effort = params.reasoningEffort
  }

  if (params.jsonMode !== 'off') {
    body.response_format = { type: 'json_object' }
  }

  return { ...body, ...params.extraBody }
}

export interface CompletionRequestAdaptation {
  body: CompletionRequestBody
  description: string
}

/**
 * 接口以 400/422 拒绝请求参数时，根据错误信息调整请求体后重试。
 * 各家兼容实现支持的参数不同，例如推理模型不接受 temperature，部分 OpenAI 模型要求 max_completion_tokens。
 * 无法确定原因时返回 null，交给调用方报错
 */
export function adaptCompletionRequestBody(
  body: CompletionRequestBody,
  errorMessage: string,
  params: MatchReviewModelParams
): CompletionRequestAdaptation | null {
  const message = errorMessage.toLowerCase()
  const without = (key: string) => {
    const { [key]: _removed, ...rest } = body
    return rest
  }

  if ('max_tokens' in body && message.includes('max_completion_tokens')) {
    const { max_tokens: maxTokens, ...rest } = body
    return {
      body: { ...rest, max_completion_tokens: maxTokens },
      description: 'renamed max_tokens to max_completion_tokens'
    }
  }

  for (const key of ['temperature', 'reasoning_effort', 'max_tokens', 'max_completion_tokens']) {
    if (key in body && message.includes(key)) {
      return { body: without(key), description: `removed ${key}` }
    }
  }

  // 未明确指出参数时，JSON 模式是最常见的不兼容项
  if ('response_format' in body && params.jsonMode === 'auto') {
    return { body: without('response_format'), description: 'removed response_format' }
  }

  return null
}
