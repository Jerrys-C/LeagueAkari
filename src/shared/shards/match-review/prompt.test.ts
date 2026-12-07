import { describe, expect, it } from 'vitest'

import {
  DEFAULT_MATCH_REVIEW_GUIDANCE,
  MATCH_REVIEW_FIXED_PROMPT,
  buildMatchReviewSystemPrompt
} from './prompt'

describe('buildMatchReviewSystemPrompt', () => {
  it('uses the built-in guidance by default', () => {
    const prompt = buildMatchReviewSystemPrompt({
      customGuidance: null,
      additionalInstructions: ''
    })

    expect(prompt).toContain(DEFAULT_MATCH_REVIEW_GUIDANCE)
    expect(prompt.endsWith(MATCH_REVIEW_FIXED_PROMPT)).toBe(true)
  })

  it('replaces only the guidance and always keeps the data reference and output format', () => {
    const prompt = buildMatchReviewSystemPrompt({
      customGuidance: 'Be very strict.',
      additionalInstructions: 'Focus on the jungle.'
    })

    expect(prompt).not.toContain(DEFAULT_MATCH_REVIEW_GUIDANCE)
    expect(prompt.startsWith('Be very strict.')).toBe(true)
    expect(prompt).toContain('Focus on the jungle.')
    expect(prompt.endsWith(MATCH_REVIEW_FIXED_PROMPT)).toBe(true)
  })
})
