import { toBasicInfo } from '@shared/data-adapter/match-history/match-basic'
import {
  type MatchParticipant,
  toParticipants
} from '@shared/data-adapter/match-history/participants'
import { type MatchTeamStats, toTeams } from '@shared/data-adapter/match-history/teams'
import type { LcuOrSgpGameDetails, LcuOrSgpGameSummary } from '@shared/data-adapter/wrapper'

import type {
  MatchReviewInput,
  MatchReviewScope,
  MatchReviewSide,
  MatchReviewTeamInput
} from '../types'
import { buildReviewEvents } from './events'
import { type ReviewPlayerResolvers, buildReviewPlayers } from './players'
import { normalizeTimeline, round } from './timeline'

export interface BuildMatchReviewInputOptions extends ReviewPlayerResolvers {
  scope: MatchReviewScope
  focusPuuid: string
  summary: LcuOrSgpGameSummary
  details?: LcuOrSgpGameDetails | null
  resolveQueueName: (queueId: number) => string
  resolveMapName: (mapId: number) => string
}

/**
 * 计算需要复盘的玩家。只分析自己 / 自己队伍 / 全部玩家
 */
export function selectReviewTargets(
  participants: MatchParticipant[],
  focus: MatchParticipant,
  scope: MatchReviewScope
) {
  switch (scope) {
    case 'self':
      return [focus]
    case 'team':
      return participants.filter((p) => p.teamIdentifier === focus.teamIdentifier)
    case 'all':
      return participants
  }
}

function toTeamInput(
  team: MatchTeamStats,
  side: MatchReviewSide,
  resolveChampionName: (championId: number) => string
): MatchReviewTeamInput {
  const objectives = team.teamInfo?.objectives

  return {
    side,
    win: team.win,
    kills: team.totalKills,
    deaths: team.totalDeaths,
    goldEarned: team.totalGoldEarned,
    dragons: objectives?.dragon.kills ?? null,
    barons: objectives?.baron.kills ?? null,
    heralds: objectives?.riftHerald.kills ?? null,
    voidgrubs: objectives?.horde.kills ?? null,
    atakhans: objectives?.atakhan?.kills ?? null,
    towers: objectives?.tower.kills ?? null,
    inhibitors: objectives?.inhibitor.kills ?? null,
    firstBlood: objectives?.champion?.first ?? null,
    firstTower: objectives?.tower.first ?? null,
    firstDragon: objectives?.dragon.first ?? null,
    firstBaron: objectives?.baron.first ?? null,
    bans: (team.teamInfo?.bans ?? [])
      .filter((ban) => ban.championId > 0)
      .map((ban) => resolveChampionName(ban.championId))
  }
}

/**
 * 将对局数据整理成发送给模型的结构化输入。
 * 不包含召唤师名，玩家统一使用 participantId 与英雄、位置标识
 */
export function buildMatchReviewInput(
  options: BuildMatchReviewInputOptions
): MatchReviewInput | null {
  const { scope, focusPuuid, summary, details, resolveChampionName } = options

  const basicInfo = toBasicInfo(summary)
  const participants = toParticipants(summary, basicInfo)
  const focus = participants.find((p) => p.puuid === focusPuuid)

  if (!focus || !basicInfo.isTwoTeam) {
    return null
  }

  const teams = toTeams(summary, basicInfo, participants)
  const timeline = normalizeTimeline(details)
  const targetPuuids = new Set(selectReviewTargets(participants, focus, scope).map((p) => p.puuid))
  const durationMinutes = Math.max(basicInfo.gameDuration / 60, 1)
  const participantById = new Map(participants.map((p) => [p.participantId, p]))

  const sideOf = (player: MatchParticipant): MatchReviewSide => {
    return player.teamIdentifier === focus.teamIdentifier ? 'ally' : 'enemy'
  }

  const labelOf = (player: MatchParticipant) => {
    const champion = resolveChampionName(player.championId)
    const position = player.position ? ` ${player.position}` : ''

    return `${champion}${position} (${sideOf(player)})`
  }

  const players = buildReviewPlayers({
    ...options,
    gameId: basicInfo.gameId,
    mapId: basicInfo.mapId,
    summary,
    participants,
    teams,
    timeline,
    durationMinutes,
    focus,
    targetPuuids,
    sideOf,
    labelOf
  })

  const events = buildReviewEvents({
    mapId: basicInfo.mapId,
    focusTeamId: focus.teamId,
    timeline,
    teamIdOf: (participantId) => participantById.get(participantId)?.teamId ?? null,
    participantIds: participants.map((p) => p.participantId)
  })

  const allyTeam = teams.teamStatMap[focus.teamIdentifier]
  const enemyTeam = teams.teamStatsArr.find((t) => t.teamIdentifier !== focus.teamIdentifier)
  const teamInputs: MatchReviewTeamInput[] = []

  if (allyTeam) {
    teamInputs.push(toTeamInput(allyTeam, 'ally', resolveChampionName))
  }

  if (enemyTeam) {
    teamInputs.push(toTeamInput(enemyTeam, 'enemy', resolveChampionName))
  }

  return {
    scope,
    game: {
      gameId: basicInfo.gameId,
      queue: options.resolveQueueName(basicInfo.queueId),
      gameMode: basicInfo.gameMode,
      map: options.resolveMapName(basicInfo.mapId),
      durationMinutes: round(durationMinutes),
      version: basicInfo.gameVersion,
      result: focus.winResult,
      endedInSurrender: focus.gameEndedInSurrender,
      endedInEarlySurrender: focus.gameEndedInEarlySurrender
    },
    teams: teamInputs,
    players,
    hasTimeline: timeline.frames.length > 0,
    hasDetailedTimeline: timeline.detailed,
    ...events
  }
}
