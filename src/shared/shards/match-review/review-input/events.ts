import type {
  MatchReviewBuilding,
  MatchReviewDamageSource,
  MatchReviewFight,
  MatchReviewInput,
  MatchReviewKill,
  MatchReviewObjective,
  MatchReviewSide,
  MatchReviewSpecialEvent
} from '../types'
import { type MapPosition, classifyZone, distance, mapDepth } from './map-zone'
import { type PositioningContext, findAwayPlayers } from './positioning'
import {
  type NormalizedTimeline,
  type TimelineDamageDetail,
  type TimelineEvent,
  type TimelineFrame,
  frameAfter,
  frameBefore,
  nonZeroId,
  round,
  toMinute
} from './timeline'

/** 相邻两次击杀间隔不超过该值，并且距离足够近时视为同一场战斗 */
const FIGHT_CHAIN_WINDOW_MS = 15_000
const FIGHT_CHAIN_DISTANCE = 3500

/** 判断被击杀者是否孤立无援 */
const ISOLATION_WINDOW_MS = 15_000
const ISOLATION_DISTANCE = 3000

const FOLLOW_UP_WINDOW_MS = 90_000
const TEAMFIGHT_MIN_PARTICIPANTS = 4
const OBJECTIVE_DEATH_WINDOW_MS = 60_000
const MAX_DAMAGE_SOURCES = 4

export interface ReviewEventContext {
  mapId: number
  focusTeamId: number
  timeline: NormalizedTimeline
  teamIdOf: (participantId: number) => number | null

  /** 所有玩家的 participantId，用于找出不在场的玩家 */
  participantIds: number[]
}

type EventsResult = Pick<
  MatchReviewInput,
  | 'teamDiffTimeline'
  | 'kills'
  | 'fights'
  | 'objectives'
  | 'buildings'
  | 'turretPlates'
  | 'specialEvents'
>

function involvedIds(event: TimelineEvent) {
  return [event.killerId, event.victimId, ...(event.assistingParticipantIds ?? [])].filter(
    (id): id is number => Boolean(id && id > 0)
  )
}

function isNear(a: TimelineEvent, b: TimelineEvent, maxDistance: number) {
  if (!a.position || !b.position) {
    return true
  }

  return distance(a.position, b.position) <= maxDistance
}

function centroid(events: TimelineEvent[]): MapPosition | null {
  const positions = events.flatMap((event) => (event.position ? [event.position] : []))

  if (positions.length === 0) {
    return null
  }

  return {
    x: positions.reduce((sum, p) => sum + p.x, 0) / positions.length,
    y: positions.reduce((sum, p) => sum + p.y, 0) / positions.length
  }
}

export function buildReviewEvents(context: ReviewEventContext): EventsResult {
  const { mapId, focusTeamId, timeline, teamIdOf } = context
  const { frames, events } = timeline

  const sideOfTeam = (teamId: number | null | undefined): MatchReviewSide | null => {
    if (!teamId) {
      return null
    }

    return teamId === focusTeamId ? 'ally' : 'enemy'
  }

  const sideOfParticipant = (participantId: number | null | undefined) => {
    return participantId ? sideOfTeam(teamIdOf(participantId)) : null
  }

  const opposite = (side: MatchReviewSide | null): MatchReviewSide | null => {
    if (!side) {
      return null
    }

    return side === 'ally' ? 'enemy' : 'ally'
  }

  const teamDiffAt = (frame: TimelineFrame | null) => {
    if (!frame) {
      return null
    }

    let gold = 0
    let xp = 0

    for (const participantFrame of Object.values(frame.participantFrames)) {
      const sign = sideOfParticipant(participantFrame.participantId) === 'ally' ? 1 : -1
      gold += sign * participantFrame.totalGold
      xp += sign * participantFrame.xp
    }

    return { gold, xp }
  }

  // team diff
  const teamDiffTimeline: EventsResult['teamDiffTimeline'] = []

  for (const frame of frames) {
    const minute = Math.round(frame.timestamp / 60000)
    const diff = teamDiffAt(frame)

    if (minute > 0 && diff) {
      teamDiffTimeline.push({ minute, ...diff })
    }
  }

  const killEvents = events.filter((event) => event.type === 'CHAMPION_KILL' && event.victimId)
  const positioning: PositioningContext = { mapId, frames, killEvents, teamIdOf }

  // 返回不在 presentIds 中的双方玩家当时所在位置
  const awayAt = (timestamp: number, position: MapPosition | null, presentIds: Set<number>) => {
    const absent = context.participantIds.filter((id) => !presentIds.has(id))
    const away = findAwayPlayers(positioning, timestamp, position, absent)

    return {
      allyAway: away.filter((p) => sideOfParticipant(p.id) === 'ally'),
      enemyAway: away.filter((p) => sideOfParticipant(p.id) === 'enemy')
    }
  }

  // objectives & buildings
  const objectives: MatchReviewObjective[] = []
  const buildings: MatchReviewBuilding[] = []
  const followUpSources: { timestamp: number; side: MatchReviewSide | null; what: string }[] = []

  for (const event of events) {
    if (event.type === 'ELITE_MONSTER_KILL') {
      const side = sideOfTeam(event.killerTeamId) ?? sideOfParticipant(event.killerId)
      const type = event.monsterSubType || event.monsterType || 'UNKNOWN'
      const present = new Set(
        [event.killerId, ...(event.assistingParticipantIds ?? [])].filter((id): id is number =>
          Boolean(id && id > 0)
        )
      )
      const recentDeaths = killEvents.filter(
        (kill) =>
          kill.timestamp <= event.timestamp &&
          kill.timestamp >= event.timestamp - OBJECTIVE_DEATH_WINDOW_MS
      )

      objectives.push({
        minute: toMinute(event.timestamp),
        side,
        type,
        killerId: nonZeroId(event.killerId),
        assistIds: event.assistingParticipantIds ?? [],
        allyDeathsBefore: recentDeaths.filter((k) => sideOfParticipant(k.victimId) === 'ally')
          .length,
        enemyDeathsBefore: recentDeaths.filter((k) => sideOfParticipant(k.victimId) === 'enemy')
          .length,
        ...awayAt(event.timestamp, event.position ?? null, present)
      })

      followUpSources.push({ timestamp: event.timestamp, side, what: type })
    } else if (event.type === 'BUILDING_KILL') {
      // teamId 为被摧毁建筑所属的队伍
      const side = opposite(sideOfTeam(event.teamId))
      const building = event.towerType || event.buildingType || 'BUILDING'

      buildings.push({
        minute: toMinute(event.timestamp),
        side,
        lane: event.laneType || null,
        building,
        killerId: nonZeroId(event.killerId),
        assistIds: event.assistingParticipantIds ?? []
      })

      followUpSources.push({
        timestamp: event.timestamp,
        side,
        what: `${event.laneType ? `${event.laneType} ` : ''}${building}`
      })
    }
  }

  // turret plates
  const plateCounts = new Map<
    string,
    { side: MatchReviewSide | null; lane: string; count: number }
  >()

  for (const event of events) {
    if (event.type !== 'TURRET_PLATE_DESTROYED') {
      continue
    }

    const side = opposite(sideOfTeam(event.teamId))
    const lane = event.laneType || 'UNKNOWN'
    const key = `${side}:${lane}`
    const entry = plateCounts.get(key) ?? { side, lane, count: 0 }

    entry.count++
    plateCounts.set(key, entry)
  }

  // fights
  const fightGroups: TimelineEvent[][] = []
  let currentGroup: TimelineEvent[] = []

  for (const kill of killEvents) {
    const last = currentGroup.at(-1)

    if (
      last &&
      kill.timestamp - last.timestamp <= FIGHT_CHAIN_WINDOW_MS &&
      isNear(kill, last, FIGHT_CHAIN_DISTANCE)
    ) {
      currentGroup.push(kill)
    } else {
      fightGroups.push(currentGroup)
      currentGroup = [kill]
    }
  }

  fightGroups.push(currentGroup)

  const fightIdByKill = new Map<TimelineEvent, number>()
  const fights: MatchReviewFight[] = []

  for (const group of fightGroups) {
    if (group.length < 2) {
      continue
    }

    const id = fights.length + 1
    const start = group[0].timestamp
    const end = group[group.length - 1].timestamp
    const participants = new Set(group.flatMap(involvedIds))
    const victims = group.map((kill) => kill.victimId!)
    const allyDeaths = victims.filter((v) => sideOfParticipant(v) === 'ally')
    const enemyDeaths = victims.filter((v) => sideOfParticipant(v) === 'enemy')

    for (const kill of group) {
      fightIdByKill.set(kill, id)
    }

    const center = centroid(group)

    fights.push({
      id,
      startMinute: toMinute(start),
      endMinute: toMinute(end),
      zone: classifyZone(center, focusTeamId, mapId),
      depth: mapDepth(center, focusTeamId, mapId),
      allyParticipants: [...participants].filter((p) => sideOfParticipant(p) === 'ally'),
      enemyParticipants: [...participants].filter((p) => sideOfParticipant(p) === 'enemy'),
      allyDeaths,
      enemyDeaths,
      firstDeathId: victims[0],
      outcome:
        allyDeaths.length < enemyDeaths.length
          ? 'ally-won'
          : allyDeaths.length > enemyDeaths.length
            ? 'enemy-won'
            : 'even',
      followUp: followUpSources
        .filter((s) => s.timestamp > end && s.timestamp <= end + FOLLOW_UP_WINDOW_MS)
        .map((s) => ({ minute: toMinute(s.timestamp), side: s.side, what: s.what })),
      goldDiffBefore: teamDiffAt(frameBefore(frames, start))?.gold ?? null,
      goldDiffAfter: teamDiffAt(frameAfter(frames, end))?.gold ?? null,
      // 小规模冲突里其他人本来就在各自线上，只为团战列出不在场的玩家
      ...(participants.size >= TEAMFIGHT_MIN_PARTICIPANTS
        ? awayAt(start, center, participants)
        : { allyAway: [], enemyAway: [] })
    })
  }

  // kills
  const kills = killEvents.map((kill): MatchReviewKill => {
    const victimId = kill.victimId!
    const victimTeamId = teamIdOf(victimId)

    const teammateNearby = killEvents.some((other) => {
      if (other === kill || Math.abs(other.timestamp - kill.timestamp) > ISOLATION_WINDOW_MS) {
        return false
      }

      if (!isNear(other, kill, ISOLATION_DISTANCE)) {
        return false
      }

      return involvedIds(other).some((id) => id !== victimId && teamIdOf(id) === victimTeamId)
    })

    return {
      minute: toMinute(kill.timestamp),
      killerId: nonZeroId(kill.killerId),
      victimId,
      assistIds: kill.assistingParticipantIds ?? [],
      zone: victimTeamId ? classifyZone(kill.position, victimTeamId, mapId) : null,
      depth: victimTeamId ? mapDepth(kill.position, victimTeamId, mapId) : null,
      bounty: kill.bounty ?? null,
      shutdownBounty: kill.shutdownBounty ? kill.shutdownBounty : null,
      victimIsolated: !teammateNearby,
      fightId: fightIdByKill.get(kill) ?? null,
      damageReceived: summarizeDamage(kill.victimDamageReceived),
      victimDamageDealt: summarizeDamage(
        kill.victimDamageDealt?.filter((detail) => detail.participantId > 0)
      )
    }
  })

  // special events
  const specialEvents: MatchReviewSpecialEvent[] = []

  for (const event of events) {
    const minute = toMinute(event.timestamp)

    if (event.type === 'CHAMPION_SPECIAL_KILL') {
      const isMulti = event.killType === 'KILL_MULTI'

      if (isMulti && (event.multiKillLength ?? 0) < 3) {
        continue
      }

      specialEvents.push({
        minute,
        side: sideOfParticipant(event.killerId),
        type: event.killType ?? 'SPECIAL_KILL',
        participantId: nonZeroId(event.killerId),
        detail: isMulti ? `${event.multiKillLength} kills` : null
      })
    } else if (event.type === 'DRAGON_SOUL_GIVEN') {
      specialEvents.push({
        minute,
        side: sideOfTeam(event.teamId),
        type: 'DRAGON_SOUL',
        participantId: null,
        detail: event.name ?? null
      })
    } else if (event.type === 'OBJECTIVE_BOUNTY_PRESTART') {
      specialEvents.push({
        minute,
        side: sideOfTeam(event.teamId),
        type: 'OBJECTIVE_BOUNTY_ACTIVE',
        participantId: null,
        detail: 'objective bounties activated for this side (it is behind)'
      })
    }
  }

  return {
    teamDiffTimeline,
    kills,
    fights,
    objectives,
    buildings,
    turretPlates: [...plateCounts.values()],
    specialEvents
  }
}

function summarizeDamage(
  details: TimelineDamageDetail[] | undefined
): MatchReviewDamageSource[] | null {
  if (!details) {
    return null
  }

  const totals = new Map<number | string, number>()

  for (const detail of details) {
    const source = detail.participantId > 0 ? detail.participantId : detail.type || detail.name
    const damage = detail.physicalDamage + detail.magicDamage + detail.trueDamage

    totals.set(source, (totals.get(source) ?? 0) + damage)
  }

  return [...totals.entries()]
    .map(([source, damage]) => ({ source, damage: round(damage, 0) }))
    .filter((item) => item.damage > 0)
    .toSorted((a, b) => b.damage - a.damage)
    .slice(0, MAX_DAMAGE_SOURCES)
}
