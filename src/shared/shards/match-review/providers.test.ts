import { describe, expect, it } from 'vitest'

import { filterValidMatchReviewTargets, normalizeMatchReviewProviders } from './providers'
import { DEFAULT_MATCH_REVIEW_MODEL_PARAMS } from './types'

describe('normalizeMatchReviewProviders', () => {
  it('trims fields, drops empty or duplicate models, stale model params and duplicate provider ids', () => {
    const providers = normalizeMatchReviewProviders([
      {
        id: 'a',
        name: ' DeepSeek ',
        baseUrl: 'https://api.deepseek.com/v1/ ',
        models: [' m1 ', '', 'm1', 'm2'],
        modelParams: {
          m1: { ...DEFAULT_MATCH_REVIEW_MODEL_PARAMS, temperature: null },
          removed: DEFAULT_MATCH_REVIEW_MODEL_PARAMS
        }
      },
      { id: 'a', name: 'Duplicate', baseUrl: '', models: [], modelParams: {} }
    ])

    expect(providers).toEqual([
      {
        id: 'a',
        name: 'DeepSeek',
        baseUrl: 'https://api.deepseek.com/v1',
        models: ['m1', 'm2'],
        modelParams: { m1: { ...DEFAULT_MATCH_REVIEW_MODEL_PARAMS, temperature: null } }
      }
    ])
  })
})

describe('filterValidMatchReviewTargets', () => {
  it('keeps only existing provider models without duplicates', () => {
    const providers = [{ id: 'a', name: 'A', baseUrl: 'x', models: ['m1'], modelParams: {} }]

    expect(
      filterValidMatchReviewTargets(
        [
          { providerId: 'a', model: 'm1' },
          { providerId: 'a', model: 'm1' },
          { providerId: 'a', model: 'removed' },
          { providerId: 'gone', model: 'm1' }
        ],
        providers
      )
    ).toEqual([{ providerId: 'a', model: 'm1' }])
  })
})
