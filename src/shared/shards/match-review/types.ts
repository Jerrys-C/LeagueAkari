export const MATCH_REVIEW_MAIN_NAMESPACE = 'match-review-main'

/**
 * 复盘范围：只分析自己、分析自己所在队伍、分析全场所有玩家
 */
export type MatchReviewScope = 'self' | 'team' | 'all'

export const MATCH_REVIEW_SCOPES: MatchReviewScope[] = ['self', 'team', 'all']

export type MatchReviewSide = 'ally' | 'enemy'

/**
 * 地图区域，均以事件所涉及玩家的视角描述（own = 该玩家所在队伍一侧）
 */
export type MatchReviewZone =
  | 'own-base'
  | 'enemy-base'
  | 'top-lane'
  | 'mid-lane'
  | 'bot-lane'
  | 'top-river'
  | 'bot-river'
  | 'own-jungle'
  | 'enemy-jungle'

export interface MatchReviewLaneDiff {
  minute: number
  gold: number
  xp: number
  cs: number
}

export interface MatchReviewGrowthPoint {
  minute: number
  gold: number
  xp: number
  cs: number
  level: number
}

export interface MatchReviewItemTiming {
  item: string
  minute: number
}

export interface MatchReviewVisionTimeline {
  /** 0-14 / 14-25 / 25+ 分钟三个阶段 */
  wardsPlaced: [number, number, number]
  controlWardsPlaced: number
  wardsKilled: [number, number, number]
}

export interface MatchReviewPlayerInput {
  participantId: number

  /** 只包含英雄与位置，不包含召唤师名 */
  label: string
  champion: string
  position: string | null
  side: MatchReviewSide
  isFocus: boolean
  isReviewTarget: boolean
  win: boolean

  spells: string[]
  runes: string[]

  level: number
  kills: number
  deaths: number
  assists: number
  kda: number
  killParticipationPercent: number
  damageToChampions: number
  physicalMagicTrueDamage: [number, number, number]
  damageSharePercent: number
  damagePerMinute: number
  damagePerGold: number
  damageTaken: number
  damageTakenSharePercent: number
  goldEarned: number
  goldSharePercent: number
  cs: number
  csPerMinute: number
  visionScore: number
  visionSharePercent: number
  damageToTowers: number
  healing: number
  shieldingOnTeammates: number | null
  crowdControlSeconds: number
  soloKills: number | null
  killsNearEnemyTurret: number | null
  killsUnderOwnTurret: number | null
  maxCsAdvantageOnLaneOpponent: number | null
  largestMultiKill: number
  pings: Record<string, number> | null
  items: string[]

  /** League Akari 本地评分 */
  akariScore: number
  akariScoreMax: number

  /** 与对位玩家的差值（正数代表领先），没有对位或没有时间线时为空 */
  laneOpponentId: number | null
  laneDiffs: MatchReviewLaneDiff[]

  /** 以下字段需要时间线；部分仅 SGP 数据源提供 */
  growth: MatchReviewGrowthPoint[]
  itemTimings: MatchReviewItemTiming[]
  skillOrder: string | null
  vision: MatchReviewVisionTimeline | null
  turretPlates: number | null
}

export interface MatchReviewTeamInput {
  side: MatchReviewSide
  win: boolean
  kills: number
  deaths: number
  goldEarned: number
  dragons: number | null
  barons: number | null
  heralds: number | null
  voidgrubs: number | null
  atakhans: number | null
  towers: number | null
  inhibitors: number | null
  firstBlood: boolean | null
  firstTower: boolean | null
  firstDragon: boolean | null
  firstBaron: boolean | null
  bans: string[]
}

export interface MatchReviewDamageSource {
  /** 玩家 participantId，或者 TOWER / MINION / MONSTER 等非玩家来源 */
  source: number | string
  damage: number
}

export interface MatchReviewKill {
  minute: number
  killerId: number | null
  victimId: number
  assistIds: number[]

  /** 以被击杀者视角描述 */
  zone: MatchReviewZone | null
  bounty: number | null
  shutdownBounty: number | null

  /** 被击杀者附近 15 秒内是否没有任何队友参与战斗 */
  victimIsolated: boolean

  /** 所属的战斗编号，单次击杀为空 */
  fightId: number | null

  /** 被击杀者死前承受伤害的主要来源（仅 SGP） */
  damageReceived: MatchReviewDamageSource[] | null
}

export interface MatchReviewFight {
  id: number
  startMinute: number
  endMinute: number

  /** 以我方视角描述 */
  zone: MatchReviewZone | null
  allyParticipants: number[]
  enemyParticipants: number[]

  /** 按死亡顺序 */
  allyDeaths: number[]
  enemyDeaths: number[]
  firstDeathId: number
  outcome: 'ally-won' | 'enemy-won' | 'even'

  /** 战斗结束后 90 秒内拿下的资源与建筑 */
  followUp: { minute: number; side: MatchReviewSide | null; what: string }[]
  goldDiffBefore: number | null
  goldDiffAfter: number | null
}

export interface MatchReviewObjective {
  minute: number
  side: MatchReviewSide | null
  type: string
  killerId: number | null
  assistIds: number[]

  /** 拿下资源前 60 秒内双方的阵亡数 */
  allyDeathsBefore: number
  enemyDeathsBefore: number
}

export interface MatchReviewBuilding {
  minute: number

  /** 推掉建筑的一方 */
  side: MatchReviewSide | null
  lane: string | null
  building: string
  killerId: number | null
  assistIds: number[]
}

export interface MatchReviewSpecialEvent {
  minute: number
  side: MatchReviewSide | null
  type: string
  participantId: number | null
  detail: string | null
}

export interface MatchReviewInput {
  scope: MatchReviewScope
  game: {
    gameId: number
    queue: string
    gameMode: string
    map: string
    durationMinutes: number
    version: string
    result: string
    endedInSurrender: boolean
    endedInEarlySurrender: boolean
  }
  teams: MatchReviewTeamInput[]
  players: MatchReviewPlayerInput[]

  hasTimeline: boolean

  /** SGP 详细时间线提供伤害明细、视野、出装与技能加点 */
  hasDetailedTimeline: boolean

  /** 我方减敌方，按分钟采样 */
  teamDiffTimeline: { minute: number; gold: number; xp: number }[]
  kills: MatchReviewKill[]
  fights: MatchReviewFight[]
  objectives: MatchReviewObjective[]
  buildings: MatchReviewBuilding[]
  turretPlates: { side: MatchReviewSide | null; lane: string; count: number }[]
  specialEvents: MatchReviewSpecialEvent[]
}

/**
 * 一个 OpenAI 兼容的模型供应商。API Key 单独加密保存，不在此结构中
 */
export interface MatchReviewProvider {
  id: string
  name: string
  baseUrl: string
  models: string[]
}

/**
 * 复盘发送目标：某个供应商下的某个模型
 */
export interface MatchReviewTarget {
  providerId: string
  model: string
}

export interface MatchReviewApiKeyStatus {
  hasApiKey: boolean
  encrypted: boolean
}

export function toMatchReviewTargetKey(target: MatchReviewTarget) {
  return `${target.providerId}::${target.model}`
}

export interface MatchReviewProviderPreset {
  name: string
  baseUrl: string
  requiresApiKey: boolean
}

/**
 * 常见的 OpenAI 兼容服务。模型名称变化较快，因此预设只提供地址，模型通过 /models 接口获取或手动填写
 */
export const MATCH_REVIEW_PROVIDER_PRESETS: MatchReviewProviderPreset[] = [
  { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', requiresApiKey: true },
  {
    name: '通义千问 (DashScope)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    requiresApiKey: true
  },
  { name: 'Moonshot (Kimi)', baseUrl: 'https://api.moonshot.cn/v1', requiresApiKey: true },
  { name: '智谱 (GLM)', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', requiresApiKey: true },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', requiresApiKey: true },
  { name: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', requiresApiKey: true },
  { name: 'Ollama', baseUrl: 'http://localhost:11434/v1', requiresApiKey: false }
]

export interface MatchReviewRequest {
  gameId: number
  focusPuuid: string
  scope: MatchReviewScope
  target: MatchReviewTarget

  /** 输出语言，例如 zh-CN 或 en */
  locale: string
  input: MatchReviewInput

  /** 忽略缓存，重新生成 */
  regenerate?: boolean
}

export const MATCH_REVIEW_DIMENSIONS = [
  'laning',
  'combat',
  'farming',
  'vision',
  'objectives'
] as const

export type MatchReviewDimension = (typeof MATCH_REVIEW_DIMENSIONS)[number]

export type MatchReviewConfidence = 'high' | 'medium' | 'low'

export interface MatchReviewMistake {
  minute: number | null
  description: string
}

export interface MatchReviewPlayerResult {
  participantId: number
  score: number
  dimensions: Record<MatchReviewDimension, number>

  /** 对本局胜负的影响：正数为推动我方取胜，负数为导致我方失利，范围 -100 ~ 100 */
  impact: number
  summary: string
  strengths: string[]
  weaknesses: string[]
  keyMistakes: MatchReviewMistake[]
  suggestions: string[]
}

export interface MatchReviewKeyMoment {
  minute: number
  description: string

  /** 对我方而言是有利还是不利 */
  favorable: boolean | null

  /** 对这一节点负主要责任（或做出主要贡献）的玩家 */
  responsibleIds: number[]
  evidence: string
  confidence: MatchReviewConfidence
}

export interface MatchReviewResult {
  summary: string

  /** 决定胜负的主要因素 */
  decidingFactors: string[]
  keyMoments: MatchReviewKeyMoment[]
  players: MatchReviewPlayerResult[]
}

export type MatchReviewCacheQuery = Pick<
  MatchReviewRequest,
  'gameId' | 'focusPuuid' | 'scope' | 'locale' | 'target'
>

export interface MatchReviewResponse {
  gameId: number
  focusPuuid: string
  scope: MatchReviewScope
  target: MatchReviewTarget
  providerName: string
  model: string
  createdAt: number
  cached: boolean
  result: MatchReviewResult
}

export const MATCH_REVIEW_ERROR_CODES = {
  notConfigured: 'match-review-not-configured',
  requestFailed: 'match-review-request-failed',
  invalidResponse: 'match-review-invalid-response',
  outputTruncated: 'match-review-output-truncated'
} as const
