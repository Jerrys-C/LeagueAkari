import { describe, expect, it } from 'vitest'

import { filterValidMatchReviewTargets, normalizeMatchReviewProviders } from './providers'

describe('normalizeMatchReviewProviders', () => {
  it('trims fields, drops empty or duplicate models and duplicate provider ids', () => {
    const providers = normalizeMatchReviewProviders([
      {
        id: 'a',
        name: ' DeepSeek ',
        baseUrl: 'https://api.deepseek.com/v1/ ',
        models: [' m1 ', '', 'm1', 'm2']
      },
      { id: 'a', name: 'Duplicate', baseUrl: '', models: [] }
    ])

    expect(providers).toEqual([
      { id: 'a', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', models: ['m1', 'm2'] }
    ])
  })
})

describe('filterValidMatchReviewTargets', () => {
  it('keeps only existing provider models without duplicates', () => {
    const providers = [{ id: 'a', name: 'A', baseUrl: 'x', models: ['m1'] }]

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
