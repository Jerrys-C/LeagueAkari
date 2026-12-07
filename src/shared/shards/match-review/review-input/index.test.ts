import {
  getOnlySgpGame,
  wrapLcuGame,
  wrapSgpSummary
} from '@shared/data-adapter/analysis/player/test-utils/fixtures'
import { toBasicInfo } from '@shared/data-adapter/match-history/match-basic'
import { toParticipants } from '@shared/data-adapter/match-history/participants'
import type { LcuOrSgpGameDetails, LcuOrSgpGameSummary } from '@shared/data-adapter/wrapper'
import {
  readLcuMatchHistoryGameFixture,
  readLcuMatchHistoryTimelineFixture
} from '@shared/test-fixtures/api'
import { describe, expect, it } from 'vitest'

import { extractJsonObject, matchReviewResultSchema } from '../result-schema'
import type { MatchReviewScope } from '../types'
import { buildMatchReviewInput } from './index'
import { classifyZone } from './map-zone'

function build(
  summary: LcuOrSgpGameSummary,
  scope: MatchReviewScope,
  details: LcuOrSgpGameDetails | null = null
) {
  const players = toParticipants(summary, toBasicInfo(summary))
  const focus = players[0]

  const input = buildMatchReviewInput({
    scope,
    focusPuuid: focus.puuid,
    summary,
    details,
    resolveChampionName: (id) => `Champion${id}`,
    resolveItemName: (id) => `Item${id}`,
    resolveSpellName: (id) => `Spell${id}`,
    resolvePerkName: (id) => `Perk${id}`,
    resolveQueueName: (id) => `Queue${id}`,
    resolveMapName: (id) => `Map${id}`
  })

  return { players, focus, input }
}

function lcuGameWithTimeline(queue: number) {
  const game = readLcuMatchHistoryGameFixture(`q_${queue}`)
  const timeline = readLcuMatchHistoryTimelineFixture(`q_${queue}`)

  return {
    summary: wrapLcuGame(game),
    details: { gameId: game.gameId, source: 'lcu', data: timeline } satisfies LcuOrSgpGameDetails
  }
}

describe('buildMatchReviewInput', () => {
  it.each([
    { scope: 'self' as const, targets: 1 },
    { scope: 'team' as const, targets: 5 },
    { scope: 'all' as const, targets: 10 }
  ])('marks $targets review targets for scope $scope', ({ scope, targets }) => {
    const { focus, input } = build(wrapSgpSummary(getOnlySgpGame('q_420')), scope)
    const reviewTargets = input?.players.filter((p) => p.isReviewTarget) ?? []

    expect(input?.players).toHaveLength(10)
    expect(reviewTargets).toHaveLength(targets)
    expect(input?.players.find((p) => p.isFocus)?.participantId).toBe(focus.participantId)

    if (scope === 'team') {
      expect(reviewTargets.every((p) => p.side === 'ally')).toBe(true)
    }
  })

  it('does not send summoner names or puuids to the model', () => {
    const { summary, details } = lcuGameWithTimeline(420)
    const { players, input } = build(summary, 'all', details)
    const serialized = JSON.stringify(input)

    for (const player of players) {
      if (player.gameName) {
        expect(serialized).not.toContain(player.gameName)
      }

      expect(serialized).not.toContain(player.puuid)
    }
  })

  it('includes every death and consistent fights even when reviewing only one player', () => {
    const { summary, details } = lcuGameWithTimeline(420)
    const { players, input } = build(summary, 'self', details)
    const totalDeaths = players.reduce((sum, p) => sum + p.deaths, 0)

    expect(input?.hasTimeline).toBe(true)
    expect(input?.kills).toHaveLength(totalDeaths)
    expect(input?.fights.length).toBeGreaterThan(0)

    for (const fight of input?.fights ?? []) {
      const fightKills = input?.kills.filter((k) => k.fightId === fight.id) ?? []

      expect(fightKills.length).toBeGreaterThanOrEqual(2)
      expect(fight.allyDeaths.length + fight.enemyDeaths.length).toBe(fightKills.length)
      expect(fight.firstDeathId).toBe(fightKills[0].victimId)
    }
  })

  it('is unavailable for modes without two teams', () => {
    expect(build(wrapSgpSummary(getOnlySgpGame('q_1750')), 'self').input).toBeNull()
  })
})

describe('classifyZone', () => {
  it.each([
    { position: { x: 400, y: 400 }, teamId: 100, zone: 'own-base' },
    { position: { x: 400, y: 400 }, teamId: 200, zone: 'enemy-base' },
    { position: { x: 9866, y: 4414 }, teamId: 100, zone: 'bot-river' },
    { position: { x: 5007, y: 10471 }, teamId: 200, zone: 'top-river' },
    { position: { x: 3821, y: 8101 }, teamId: 100, zone: 'own-jungle' },
    { position: { x: 3821, y: 8101 }, teamId: 200, zone: 'enemy-jungle' },
    { position: { x: 7400, y: 7300 }, teamId: 100, zone: 'mid-lane' }
  ])('classifies $position as $zone for team $teamId', ({ position, teamId, zone }) => {
    expect(classifyZone(position, teamId, 11)).toBe(zone)
  })

  it('does not classify other maps', () => {
    expect(classifyZone({ x: 400, y: 400 }, 100, 12)).toBeNull()
  })
})

describe('match review result parsing', () => {
  it('accepts fenced JSON and normalizes loose model output', () => {
    const raw = extractJsonObject(
      '```json\n{"summary":"ok","keyMoments":[{"minute":"12","description":"d","responsibleIds":["3"],"confidence":"certain"}],"players":[{"participantId":"3","score":"120","impact":-150,"dimensions":{"laning":55},"summary":"s","strengths":["a",""]}]}\n```'
    )

    const result = matchReviewResultSchema.parse(raw)

    expect(result.decidingFactors).toEqual([])
    expect(result.keyMoments[0]).toMatchObject({
      minute: 12,
      responsibleIds: [3],
      favorable: null,
      confidence: 'medium'
    })
    expect(result.players[0]).toMatchObject({
      participantId: 3,
      score: 100,
      impact: -100,
      dimensions: { laning: 55, combat: 0 },
      strengths: ['a'],
      weaknesses: [],
      keyMistakes: []
    })
  })
})
