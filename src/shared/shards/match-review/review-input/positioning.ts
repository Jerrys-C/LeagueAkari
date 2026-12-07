import type { MatchReviewAwayPlayer, MatchReviewLaneTrade, MatchReviewZone } from '../types'
import { type MapPosition, classifyZone, distance } from './map-zone'
import { type TimelineEvent, type TimelineFrame, frameNearest } from './timeline'

/** 对线期按分钟统计换血，超过该时间后多为团战，不再按对位比较 */
const LANING_PHASE_END_MINUTE = 14

/** 在帧采样时刻距离战场超过该值的玩家视为不在场 */
const AWAY_DISTANCE = 4500

/** 手上未花的金币达到该值时记录，用于判断回城时机 */
const HELD_GOLD_THRESHOLD = 1500

/**
 * 粗略估算的复活时间：前期约 10 秒，之后每分钟约增加 1.5 秒，上限 75 秒
 */
function estimatedRespawnMs(timestamp: number) {
  return Math.min(75, 10 + 1.5 * (timestamp / 60_000)) * 1000
}

export interface PositioningContext {
  mapId: number
  frames: TimelineFrame[]
  killEvents: TimelineEvent[]
  teamIdOf: (participantId: number) => number | null
}

/**
 * 根据每分钟的位置采样，生成玩家的移动轨迹，例如 "0 own-base, 1 top-lane, 6 top-river"。
 * 区域以该玩家自己的视角描述，连续相同的区域会合并
 */
export function summarizeMovement(
  frames: TimelineFrame[],
  participantId: number,
  teamId: number,
  mapId: number
) {
  const segments: string[] = []
  let lastZone: MatchReviewZone | null = null

  for (const frame of frames) {
    const zone = classifyZone(frame.participantFrames[participantId]?.position, teamId, mapId)

    if (zone && zone !== lastZone) {
      segments.push(`${Math.round(frame.timestamp / 60_000)} ${zone}`)
      lastZone = zone
    }
  }

  return segments.length ? segments.join(', ') : null
}

/**
 * 对线期每分钟的换血情况：双方该分钟内对英雄造成的伤害，以及分钟末的血量百分比。
 * 只在 SGP 详细时间线中可用；伤害包含对其他英雄（如来抓的打野）造成的部分
 */
export function computeLaneTrades(
  frames: TimelineFrame[],
  participantId: number,
  opponentId: number | null
): MatchReviewLaneTrade[] | null {
  if (!opponentId) {
    return null
  }

  const trades: MatchReviewLaneTrade[] = []

  for (let index = 1; index < frames.length; index++) {
    const minute = Math.round(frames[index].timestamp / 60_000)

    if (minute > LANING_PHASE_END_MINUTE) {
      break
    }

    const self = frames[index].participantFrames[participantId]
    const other = frames[index].participantFrames[opponentId]
    const selfBefore = frames[index - 1].participantFrames[participantId]
    const otherBefore = frames[index - 1].participantFrames[opponentId]

    if (!self?.damageStats || !other?.damageStats || !self.championStats || !other.championStats) {
      return null
    }

    const dealt =
      self.damageStats.totalDamageDoneToChampions -
      (selfBefore?.damageStats?.totalDamageDoneToChampions ?? 0)
    const opponentDealt =
      other.damageStats.totalDamageDoneToChampions -
      (otherBefore?.damageStats?.totalDamageDoneToChampions ?? 0)

    // 双方都没有造成伤害的分钟没有信息量
    if (dealt <= 0 && opponentDealt <= 0) {
      continue
    }

    trades.push([
      minute,
      Math.round(dealt),
      Math.round(opponentDealt),
      healthPercent(self.championStats),
      healthPercent(other.championStats)
    ])
  }

  return trades
}

function healthPercent(stats: { health: number; healthMax: number }) {
  return stats.healthMax > 0 ? Math.round((stats.health / stats.healthMax) * 100) : 0
}

/**
 * 每分钟采样时手上金币较多的时刻，格式为 [minute, gold]
 */
export function findHeldGold(frames: TimelineFrame[], participantId: number) {
  const moments: [number, number][] = []

  for (const frame of frames) {
    const gold = frame.participantFrames[participantId]?.currentGold

    if (gold !== undefined && gold >= HELD_GOLD_THRESHOLD) {
      moments.push([Math.round(frame.timestamp / 60_000), Math.round(gold)])
    }
  }

  return moments
}

/**
 * 战斗或资源发生时不在场的玩家，以及他们当时所在的区域（取最近一帧，误差不超过 30 秒）。
 * 刚阵亡、可能还在等待复活的玩家标记为 dead
 */
export function findAwayPlayers(
  context: PositioningContext,
  timestamp: number,
  position: MapPosition | null,
  candidateIds: number[]
): MatchReviewAwayPlayer[] {
  const { mapId, frames, killEvents, teamIdOf } = context
  const frame = frameNearest(frames, timestamp)

  if (!frame || !position) {
    return []
  }

  return candidateIds.flatMap((participantId): MatchReviewAwayPlayer[] => {
    const died = killEvents.some(
      (kill) =>
        kill.victimId === participantId &&
        kill.timestamp < timestamp &&
        timestamp - kill.timestamp <= estimatedRespawnMs(kill.timestamp)
    )

    if (died) {
      return [{ id: participantId, zone: null, dead: true }]
    }

    const playerPosition = frame.participantFrames[participantId]?.position
    const teamId = teamIdOf(participantId)

    if (!playerPosition || !teamId || distance(playerPosition, position) <= AWAY_DISTANCE) {
      return []
    }

    return [{ id: participantId, zone: classifyZone(playerPosition, teamId, mapId), dead: false }]
  })
}
