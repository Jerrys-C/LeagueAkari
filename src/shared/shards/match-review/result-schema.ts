import { z } from 'zod'

import { MATCH_REVIEW_DIMENSIONS, type MatchReviewDimension, type MatchReviewResult } from './types'

const score = z.coerce
  .number()
  .catch(0)
  .transform((value) => Math.round(Math.min(100, Math.max(0, value))))

const textList = z
  .array(z.coerce.string())
  .catch([])
  .transform((items) => items.map((item) => item.trim()).filter(Boolean))

const dimensionsSchema = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform((value) => {
    const dimensions = {} as Record<MatchReviewDimension, number>

    for (const key of MATCH_REVIEW_DIMENSIONS) {
      dimensions[key] = score.parse(value[key])
    }

    return dimensions
  })

const idList = z.array(z.coerce.number().int()).catch([])

const mistakeSchema = z.object({
  minute: z.coerce.number().nullable().catch(null),
  description: z.coerce.string()
})

const playerResultSchema = z.object({
  participantId: z.coerce.number().int(),
  score,
  dimensions: dimensionsSchema,
  impact: z.coerce
    .number()
    .catch(0)
    .transform((value) => Math.round(Math.min(100, Math.max(-100, value)))),
  summary: z.coerce.string().catch(''),
  strengths: textList,
  weaknesses: textList,
  keyMistakes: z.array(mistakeSchema).catch([]),
  suggestions: textList
})

const keyMomentSchema = z.object({
  minute: z.coerce.number().catch(0),
  description: z.coerce.string(),
  favorable: z.boolean().nullable().catch(null),
  responsibleIds: idList,
  evidence: z.coerce.string().catch(''),
  confidence: z.enum(['high', 'medium', 'low']).catch('medium')
})

/**
 * 模型输出的结构校验。模型偶尔会输出字符串形式的数字或缺少可选字段，这里尽量宽松地纠正
 */
export const matchReviewResultSchema: z.ZodType<MatchReviewResult> = z.object({
  summary: z.coerce.string(),
  decidingFactors: textList,
  keyMoments: z.array(keyMomentSchema).catch([]),
  players: z.array(playerResultSchema)
})

/**
 * 从模型的文本输出中取出 JSON。兼容 ```json 代码块包裹的情况
 */
export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  const candidate = fenced ? fenced[1].trim() : trimmed

  try {
    return JSON.parse(candidate)
  } catch {
    const start = candidate.indexOf('{')
    const end = candidate.lastIndexOf('}')

    if (start === -1 || end <= start) {
      throw new Error('No JSON object found in model output')
    }

    return JSON.parse(candidate.slice(start, end + 1))
  }
}
