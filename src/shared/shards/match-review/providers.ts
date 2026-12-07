import { z } from 'zod'

import type { MatchReviewProvider, MatchReviewTarget } from './types'

export const matchReviewProvidersSchema = z.array(
  z.object({
    id: z.string().min(1),
    name: z.string(),
    baseUrl: z.string(),
    models: z.array(z.string())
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
    result.push({
      id: provider.id,
      name: provider.name.trim(),
      baseUrl: provider.baseUrl.trim().replace(/\/+$/, ''),
      models: [...new Set(provider.models.map((model) => model.trim()).filter(Boolean))]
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
