import { z } from 'zod'

import {
  DEFAULT_MATCH_REVIEW_MODEL_PARAMS,
  MATCH_REVIEW_JSON_MODES,
  MATCH_REVIEW_MAX_TIMEOUT_SECONDS,
  MATCH_REVIEW_MIN_TIMEOUT_SECONDS,
  MATCH_REVIEW_REASONING_EFFORTS,
  type MatchReviewModelParams,
  type MatchReviewProvider,
  type MatchReviewTarget
} from './types'

const defaults = DEFAULT_MATCH_REVIEW_MODEL_PARAMS

export const matchReviewModelParamsSchema = z.object({
  temperature: z.number().min(0).max(2).nullable().default(defaults.temperature),
  maxTokens: z.number().int().positive().nullable().default(defaults.maxTokens),
  reasoningEffort: z.enum(MATCH_REVIEW_REASONING_EFFORTS).nullable().default(null),
  jsonMode: z.enum(MATCH_REVIEW_JSON_MODES).default(defaults.jsonMode),
  stream: z.boolean().default(defaults.stream),
  timeoutSeconds: z
    .number()
    .int()
    .min(MATCH_REVIEW_MIN_TIMEOUT_SECONDS)
    .max(MATCH_REVIEW_MAX_TIMEOUT_SECONDS)
    .default(defaults.timeoutSeconds),
  extraBody: z.record(z.string(), z.unknown()).default({})
})

export const matchReviewProvidersSchema = z.array(
  z.object({
    id: z.string().min(1),
    name: z.string(),
    baseUrl: z.string(),
    models: z.array(z.string()),
    modelParams: z.record(z.string(), matchReviewModelParamsSchema).default({})
  })
)

export const matchReviewTargetsSchema = z.array(
  z.object({
    providerId: z.string(),
    model: z.string()
  })
)

/**
 * 去除空白、空模型、重复模型与重复的供应商 id
 */
export function normalizeMatchReviewProviders(
  providers: MatchReviewProvider[]
): MatchReviewProvider[] {
  const seen = new Set<string>()
  const result: MatchReviewProvider[] = []

  for (const provider of providers) {
    if (!provider.id || seen.has(provider.id)) {
      continue
    }

    seen.add(provider.id)

    const models = [...new Set(provider.models.map((model) => model.trim()).filter(Boolean))]
    const modelParams: Record<string, MatchReviewModelParams> = {}

    // 只保留仍在列表中的模型参数
    for (const model of models) {
      const params = provider.modelParams?.[model]

      if (params) {
        modelParams[model] = params
      }
    }

    result.push({
      id: provider.id,
      name: provider.name.trim(),
      baseUrl: provider.baseUrl.trim().replace(/\/+$/, ''),
      models,
      modelParams
    })
  }

  return result
}

/**
 * 只保留仍然存在的供应商与模型，并去除重复项
 */
export function filterValidMatchReviewTargets(
  targets: MatchReviewTarget[],
  providers: MatchReviewProvider[]
): MatchReviewTarget[] {
  const seen = new Set<string>()

  return targets.filter((target) => {
    const key = `${target.providerId}::${target.model}`
    const provider = providers.find((p) => p.id === target.providerId)

    if (seen.has(key) || !provider?.models.includes(target.model)) {
      return false
    }

    seen.add(key)
    return true
  })
}
