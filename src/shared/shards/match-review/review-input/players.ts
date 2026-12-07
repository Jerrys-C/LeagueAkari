import { analyzeGame } from '@shared/data-adapter/analysis/player'
import type { MatchParticipant } from '@shared/data-adapter/match-history/participants'
import type { TeamsAdapterResult } from '@shared/data-adapter/match-history/teams'
import type { LcuOrSgpGameSummary } from '@shared/data-adapter/wrapper'

import type {
  MatchReviewGrowthPoint,
  MatchReviewItemTiming,
  MatchReviewLaneDiff,
  MatchReviewPlayerInput,
  MatchReviewSide,
  MatchReviewVisionTimeline
} from '../types'
import { computeLaneTrades, findHeldGold, summarizeMovement } from './positioning'
import {
  type NormalizedTimeline,
  type TimelineFrame,
  csOf,
  frameAtMinute,
  round,
  toMinute
} from './timeline'

const LANE_DIFF_MINUTES = [5, 10, 15, 20]
const GROWTH_INTERVAL_MINUTES = 5
const VISION_PHASE_ENDS_MS = [14 * 60_000, 25 * 60_000]
const SKILL_SLOT_KEYS = ['', 'Q', 'W', 'E', 'R']
const CONTROL_WARD_TYPE = 'CONTROL_WARD'

export interface ReviewPlayerResolvers {
  resolveChampionName: (championId: number) => string
  resolveItemName: (itemId: number) => string
  resolveSpellName: (spellId: number) => string
  resolvePerkName: (perkId: number) => string
}

export interface ReviewPlayerContext extends ReviewPlayerResolvers {
  gameId: number
  mapId: number
  summary: LcuOrSgpGameSummary
  participants: MatchParticipant[]
  teams: TeamsAdapterResult
  timeline: NormalizedTimeline
  durationMinutes: number
  focus: MatchParticipant
  targetPuuids: Set<string>
  sideOf: (player: MatchParticipant) => MatchReviewSide
  labelOf: (player: MatchParticipant) => string
}

function percent(value: number, total: number) {
  if (!total) {
    return 0
  }

  return round((value / total) * 100)
}

function findLaneOpponent(participants: MatchParticipant[], player: MatchParticipant) {
  if (!player.position) {
    return null
  }

  const opponents = participants.filter(
    (p) => p.teamIdentifier !== player.teamIdentifier && p.position === player.position
  )

  return opponents.length === 1 ? opponents[0] : null
}

function computeLaneDiffs(
  frames: TimelineFrame[],
  player: MatchParticipant,
  opponent: MatchParticipant | null
): MatchReviewLaneDiff[] {
  if (!opponent) {
    return []
  }

  const diffs: MatchReviewLaneDiff[] = []

  for (const minute of LANE_DIFF_MINUTES) {
    const frame = frameAtMinute(frames, minute)
    const self = frame?.participantFrames[player.participantId]
    const other = frame?.participantFrames[opponent.participantId]

    if (!self || !other) {
      continue
    }

    diffs.push({
      minute,
      gold: self.totalGold - other.totalGold,
      xp: self.xp - other.xp,
      cs: csOf(self) - csOf(other)
    })
  }

  return diffs
}

function computeGrowth(frames: TimelineFrame[], player: MatchParticipant) {
  const growth: MatchReviewGrowthPoint[] = []

  for (const frame of frames) {
    const minute = Math.round(frame.timestamp / 60000)
    const participantFrame = frame.participantFrames[player.participantId]

    if (minute === 0 || minute % GROWTH_INTERVAL_MINUTES !== 0 || !participantFrame) {
      continue
    }

    growth.push({
      minute,
      gold: participantFrame.totalGold,
      xp: participantFrame.xp,
      cs: csOf(participantFrame),
      level: participantFrame.level
    })
  }

  return growth
}

function phaseIndex(timestamp: number) {
  const index = VISION_PHASE_ENDS_MS.findIndex((end) => timestamp < end)

  return index === -1 ? VISION_PHASE_ENDS_MS.length : index
}

function nonZeroPings(player: MatchParticipant) {
  if (!player.pings) {
    return null
  }

  const entries = Object.entries(player.pings).filter(([, count]) => count > 0)

  return entries.length ? Object.fromEntries(entries) : null
}

export function buildReviewPlayers(context: ReviewPlayerContext): MatchReviewPlayerInput[] {
  const { participants, teams, timeline, durationMinutes, focus, targetPuuids } = context
  const { frames, events, detailed } = timeline

  return participants.map((player): MatchReviewPlayerInput => {
    const analysis = analyzeGame({ gameId: context.gameId, summary: context.summary }, player.puuid)
    const team = teams.teamStatMap[player.teamIdentifier]
    const opponent = findLaneOpponent(participants, player)
    const ownEvents = events.filter(
      (e) => e.participantId === player.participantId || e.creatorId === player.participantId
    )

    // 最终出装的成型时间：取最后一次购买该装备的时间
    const itemTimings: MatchReviewItemTiming[] = []

    if (detailed) {
      for (const itemId of player.items) {
        if (itemId <= 0) {
          continue
        }

        const purchase = ownEvents.findLast(
          (e) => e.type === 'ITEM_PURCHASED' && e.itemId === itemId
        )

        if (purchase) {
          itemTimings.push({
            item: context.resolveItemName(itemId),
            minute: toMinute(purchase.timestamp)
          })
        }
      }
    }

    const skillOrder = detailed
      ? ownEvents
          .filter((e) => e.type === 'SKILL_LEVEL_UP' && e.levelUpType !== 'EVOLVE')
          .map((e) => SKILL_SLOT_KEYS[e.skillSlot ?? 0] ?? '')
          .join('') || null
      : null

    let vision: MatchReviewVisionTimeline | null = null

    if (detailed) {
      vision = { wardsPlaced: [0, 0, 0], controlWardsPlaced: 0, wardsKilled: [0, 0, 0] }

      for (const event of events) {
        if (event.type === 'WARD_PLACED' && event.creatorId === player.participantId) {
          if (event.wardType === 'UNDEFINED') {
            continue
          }

          vision.wardsPlaced[phaseIndex(event.timestamp)]++

          if (event.wardType === CONTROL_WARD_TYPE) {
            vision.controlWardsPlaced++
          }
        } else if (event.type === 'WARD_KILL' && event.killerId === player.participantId) {
          vision.wardsKilled[phaseIndex(event.timestamp)]++
        }
      }
    }

    const turretPlates = detailed
      ? events.filter(
          (e) => e.type === 'TURRET_PLATE_DESTROYED' && e.killerId === player.participantId
        ).length
      : null

    return {
      participantId: player.participantId,
      label: context.labelOf(player),
      champion: context.resolveChampionName(player.championId),
      position: player.position || null,
      side: context.sideOf(player),
      isFocus: player.puuid === focus.puuid,
      isReviewTarget: targetPuuids.has(player.puuid),
      win: player.win,

      spells: player.spells.filter((id) => id > 0).map((id) => context.resolveSpellName(id)),
      runes: player.perks.styles
        .flatMap((style) => style.selections.map((selection) => selection.perk))
        .filter((perk) => perk > 0)
        .map((perk) => context.resolvePerkName(perk)),

      level: player.level,
      kills: player.kills,
      deaths: player.deaths,
      assists: player.assists,
      kda: round(player.kda, 2),
      killParticipationPercent: round(player.killParticipation * 100),
      damageToChampions: player.totalDamageDealtToChampions,
      physicalMagicTrueDamage: [
        player.physicalDamageDealtToChampions,
        player.magicDamageDealtToChampions,
        player.trueDamageDealtToChampions
      ],
      damageSharePercent: percent(
        player.totalDamageDealtToChampions,
        team?.totalDamageDealtToChampions ?? 0
      ),
      damagePerMinute: round(player.totalDamageDealtToChampions / durationMinutes, 0),
      damagePerGold: round(player.damageGoldEfficiency, 2),
      damageTaken: player.totalDamageTaken,
      damageTakenSharePercent: percent(player.totalDamageTaken, team?.totalDamageTaken ?? 0),
      goldEarned: player.goldEarned,
      goldSharePercent: percent(player.goldEarned, team?.totalGoldEarned ?? 0),
      cs: player.cs,
      csPerMinute: round(player.cs / durationMinutes),
      visionScore: player.visionScore,
      visionSharePercent: round((analysis?.summary.visionScorePercentageOfTeam ?? 0) * 100),
      damageToTowers: player.totalDamageToTowers,
      healing: player.totalHeal,
      shieldingOnTeammates: player.totalDamageShieldedOnTeammates,
      crowdControlSeconds: player.timeCCingOthers,
      soloKills: player.soloKills,
      killsNearEnemyTurret: player.killsNearEnemyTurret,
      killsUnderOwnTurret: player.killsUnderOwnTurret,
      maxCsAdvantageOnLaneOpponent: player.maxCsAdvantageOnLaneOpponent,
      largestMultiKill: player.pentaKills
        ? 5
        : player.quadraKills
          ? 4
          : player.tripleKills
            ? 3
            : player.doubleKills
              ? 2
              : player.kills
                ? 1
                : 0,
      pings: nonZeroPings(player),
      items: player.items
        .filter((itemId) => itemId > 0)
        .map((itemId) => context.resolveItemName(itemId)),

      akariScore: round(analysis?.akariScore.total ?? 0),
      akariScoreMax: analysis?.akariScore.maxScore ?? 0,

      laneOpponentId: opponent?.participantId ?? null,
      laneDiffs: computeLaneDiffs(frames, player, opponent),

      growth: computeGrowth(frames, player),
      itemTimings,
      skillOrder,
      vision,
      turretPlates,

      movement: summarizeMovement(frames, player.participantId, player.teamId, context.mapId),
      laneTrades: detailed
        ? computeLaneTrades(frames, player.participantId, opponent?.participantId ?? null)
        : null,
      heldGold: findHeldGold(frames, player.participantId)
    }
  })
}
