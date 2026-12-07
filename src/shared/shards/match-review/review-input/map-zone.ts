import type { MatchReviewZone } from '../types'

export const SUMMONERS_RIFT_MAP_ID = 11

/** 召唤师峡谷坐标范围约为 0 ~ 14800，蓝色方基地位于左下角 */
const MAP_SIZE = 14800
const BLUE_TEAM_ID = 100

export interface MapPosition {
  x: number
  y: number
}

function isInBlueBase({ x, y }: MapPosition) {
  return x < 4600 && y < 4600 && x + y < 7600
}

/**
 * 将召唤师峡谷坐标划分为区域，并以 perspectiveTeamId 一方的视角描述己方 / 敌方
 * 非召唤师峡谷地图返回 null
 */
export function classifyZone(
  position: MapPosition | null | undefined,
  perspectiveTeamId: number,
  mapId: number
): MatchReviewZone | null {
  if (mapId !== SUMMONERS_RIFT_MAP_ID || !position) {
    return null
  }

  const { x, y } = position
  const isBlue = perspectiveTeamId === BLUE_TEAM_ID

  if (isInBlueBase(position)) {
    return isBlue ? 'own-base' : 'enemy-base'
  }

  if (isInBlueBase({ x: MAP_SIZE - x, y: MAP_SIZE - y })) {
    return isBlue ? 'enemy-base' : 'own-base'
  }

  if (x < 2200 || y > 12600) {
    return 'top-lane'
  }

  if (y < 2200 || x > 12600) {
    return 'bot-lane'
  }

  if (Math.abs(x - y) < 1300) {
    return 'mid-lane'
  }

  if (Math.abs(x + y - MAP_SIZE) < 1400) {
    return y > x ? 'top-river' : 'bot-river'
  }

  const isBlueJungle = x + y < MAP_SIZE

  return isBlueJungle === isBlue ? 'own-jungle' : 'enemy-jungle'
}

export function distance(a: MapPosition, b: MapPosition) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}
