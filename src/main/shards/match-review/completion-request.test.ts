import { DEFAULT_MATCH_REVIEW_MODEL_PARAMS } from '@shared/shards/match-review'
import { describe, expect, it } from 'vitest'

import { adaptCompletionRequestBody, buildCompletionRequestBody } from './completion-request'

const messages = [{ role: 'user' as const, content: 'hi' }]

describe('buildCompletionRequestBody', () => {
  it('omits null parameters and lets extra body override', () => {
    const body = buildCompletionRequestBody('m', messages, {
      ...DEFAULT_MATCH_REVIEW_MODEL_PARAMS,
      temperature: null,
      maxTokens: 4096,
      reasoningEffort: 'high',
      jsonMode: 'off',
      extraBody: { enable_thinking: true, max_tokens: 2048 }
    })

    expect(body).toEqual({
      model: 'm',
      messages,
      stream: true,
      max_tokens: 2048,
      reasoning_effort: 'high',
      enable_thinking: true
    })
  })
})

describe('adaptCompletionRequestBody', () => {
  const params = DEFAULT_MATCH_REVIEW_MODEL_PARAMS
  const body = buildCompletionRequestBody('m', messages, params)

  it.each([
    [
      "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead.",
      'renamed max_tokens to max_completion_tokens'
    ],
    ["Unsupported value: 'temperature' does not support 0.3", 'removed temperature'],
    ['max_tokens must be less than or equal to 4096', 'removed max_tokens'],
    ['Invalid request', 'removed response_format']
  ])('adapts the request for %s', (message, description) => {
    expect(adaptCompletionRequestBody(body, message, params)?.description).toBe(description)
  })

  it('gives up when nothing can be adapted', () => {
    const minimal = buildCompletionRequestBody('m', messages, {
      ...params,
      temperature: null,
      maxTokens: null,
      jsonMode: 'on'
    })

    expect(
      adaptCompletionRequestBody(minimal, 'Invalid request', { ...params, jsonMode: 'on' })
    ).toBeNull()
  })
})
