import { toFrames } from '@shared/data-adapter/match-history/frames'
import type { LcuOrSgpGameDetails } from '@shared/data-adapter/wrapper'

import type { MapPosition } from './map-zone'

/**
 * LCU 与 SGP 时间线的公共超集。LCU 只包含击杀、建筑与野怪事件，其余字段为空
 */
export interface TimelineEvent {
  type: string
  timestamp: number
  position?: MapPosition
  participantId?: number
  creatorId?: number
  killerId?: number
  victimId?: number
  killerTeamId?: number
  teamId?: number
  assistingParticipantIds?: number[]
  bounty?: number
  shutdownBounty?: number
  monsterType?: string
  monsterSubType?: string
  buildingType?: string
  towerType?: string
  laneType?: string
  wardType?: string
  itemId?: number
  skillSlot?: number
  levelUpType?: string
  killType?: string
  multiKillLength?: number
  name?: string
  victimDamageReceived?: {
    participantId: number
    type: string
    name: string
    physicalDamage: number
    magicDamage: number
    trueDamage: number
  }[]
}

export interface TimelineParticipantFrame {
  participantId: number
  totalGold: number
  xp: number
  level: number
  minionsKilled: number
  jungleMinionsKilled: number
  position?: MapPosition
}

export interface TimelineFrame {
  timestamp: number
  events: TimelineEvent[]
  participantFrames: Record<string, TimelineParticipantFrame>
}

export interface NormalizedTimeline {
  frames: TimelineFrame[]
  events: TimelineEvent[]
  detailed: boolean
}

export function normalizeTimeline(details: LcuOrSgpGameDetails | null | undefined) {
  if (!details) {
    return { frames: [], events: [], detailed: false } satisfies NormalizedTimeline
  }

  const frames = toFrames(details) as unknown as TimelineFrame[]
  const events = frames
    .flatMap((frame) => frame.events ?? [])
    .toSorted((a, b) => a.timestamp - b.timestamp)

  return { frames, events, detailed: details.source === 'sgp' } satisfies NormalizedTimeline
}

export function round(value: number, digits = 1) {
  const factor = 10 ** digits

  return Math.round(value * factor) / factor
}

export function toMinute(timestamp: number) {
  return round(timestamp / 60000)
}

export function frameAtMinute(frames: TimelineFrame[], minute: number) {
  return frames.find((frame) => Math.round(frame.timestamp / 60000) === minute) ?? null
}

/**
 * 取不晚于 timestamp 的最后一帧
 */
export function frameBefore(frames: TimelineFrame[], timestamp: number) {
  let result: TimelineFrame | null = null

  for (const frame of frames) {
    if (frame.timestamp > timestamp) {
      break
    }

    result = frame
  }

  return result
}

/**
 * 取不早于 timestamp 的第一帧
 */
export function frameAfter(frames: TimelineFrame[], timestamp: number) {
  return frames.find((frame) => frame.timestamp >= timestamp) ?? null
}

export function csOf(frame: TimelineParticipantFrame) {
  return frame.minionsKilled + frame.jungleMinionsKilled
}

export function nonZeroId(id: number | undefined) {
  return id && id > 0 ? id : null
}
