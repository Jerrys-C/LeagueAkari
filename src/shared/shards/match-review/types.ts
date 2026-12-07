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

/**
 * 对线期某一分钟的换血：[分钟, 本人对英雄伤害, 对位对英雄伤害, 本人血量%, 对位血量%]
 */
export type MatchReviewLaneTrade = [number, number, number, number, number]

/**
 * 战斗或资源发生时不在场的玩家。zone 以该玩家自己的视角描述；dead 表示可能还在等待复活
 */
export interface MatchReviewAwayPlayer {
  id: number
  zone: MatchReviewZone | null
  dead: boolean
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

  /** 按分钟位置采样得到的移动轨迹，例如 "0 own-base, 1 top-lane, 6 top-river"（仅召唤师峡谷） */
  movement: string | null

  /** 对线期换血（仅 SGP 且有对位时） */
  laneTrades: MatchReviewLaneTrade[] | null

  /** 手上未花费金币较多的时刻 [分钟, 金币] */
  heldGold: [number, number][]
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

  /** 以被击杀者视角的纵深，0 为己方泉水，1 为敌方泉水（仅召唤师峡谷） */
  depth: number | null

  /** 被击杀者死前承受伤害的主要来源（仅 SGP） */
  damageReceived: MatchReviewDamageSource[] | null

  /** 被击杀者死前对各英雄造成的伤害，用于判断是否打出了交换（仅 SGP） */
  victimDamageDealt: MatchReviewDamageSource[] | null
}

export interface MatchReviewFight {
  id: number
  startMinute: number
  endMinute: number

  /** 以我方视角描述 */
  zone: MatchReviewZone | null
  depth: number | null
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

  /** 未参战的玩家当时所在位置 */
  allyAway: MatchReviewAwayPlayer[]
  enemyAway: MatchReviewAwayPlayer[]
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

  /** 资源被拿下时远离资源点的玩家 */
  allyAway: MatchReviewAwayPlayer[]
  enemyAway: MatchReviewAwayPlayer[]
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

  /**
   * 按模型名称保存的请求参数。没有条目的模型使用默认参数
   */
  modelParams: Record<string, MatchReviewModelParams>
}

/**
 * 推理深度，对应 OpenAI 兼容接口的 reasoning_effort
 */
export type MatchReviewReasoningEffort = 'minimal' | 'low' | 'medium' | 'high'

export const MATCH_REVIEW_REASONING_EFFORTS: MatchReviewReasoningEffort[] = [
  'minimal',
  'low',
  'medium',
  'high'
]

/**
 * auto: 发送 response_format，接口不支持时自动去掉；on: 始终发送；off: 不发送，只依靠提示词约束
 */
export type MatchReviewJsonMode = 'auto' | 'on' | 'off'

export const MATCH_REVIEW_JSON_MODES: MatchReviewJsonMode[] = ['auto', 'on', 'off']

/**
 * 单个模型的请求参数。值为 null 时不发送该参数，使用服务端默认值
 */
export interface MatchReviewModelParams {
  temperature: number | null
  maxTokens: number | null
  reasoningEffort: MatchReviewReasoningEffort | null
  jsonMode: MatchReviewJsonMode

  /**
   * 流式接收。生成期间持续有数据返回，可以显示进度，也能避免代理或网关因长时间无响应断开连接
   */
  stream: boolean

  /** 整个请求的最长等待时间 */
  timeoutSeconds: number

  /**
   * 原样合并到请求体中的额外参数，用于各家特有的选项，例如 enable_thinking、thinking
   */
  extraBody: Record<string, unknown>
}

export const DEFAULT_MATCH_REVIEW_MODEL_PARAMS: MatchReviewModelParams = {
  // 评分需要稳定，较低的温度能减少同一对局多次生成之间的差异。推理模型不支持时会自动去掉
  temperature: 0.3,

  // 复盘全部 10 名玩家时输出较长，部分服务默认的输出上限不够。超出模型上限时会自动去掉
  maxTokens: 8192,
  reasoningEffort: null,
  jsonMode: 'auto',
  stream: true,

  // 推理模型分析一整局数据可能需要几分钟
  timeoutSeconds: 600,
  extraBody: {}
}

export function resolveMatchReviewModelParams(
  provider: MatchReviewProvider,
  model: string
): MatchReviewModelParams {
  return { ...DEFAULT_MATCH_REVIEW_MODEL_PARAMS, ...provider.modelParams[model] }
}

/**
 * 复盘提示词的自定义设置
 */
export interface MatchReviewPromptSettings {
  /**
   * 替换内置的复盘指导（分析方法、归责与评分标准）。null 表示使用内置版本。
   * 数据说明与输出格式始终由程序附加，保证结果可以被解析
   */
  customGuidance: string | null

  /**
   * 追加在指导之后的个人要求，例如更严格的评分或侧重某个位置
   */
  additionalInstructions: string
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

  /** 由渲染进程生成，用于接收这次请求的进度事件 */
  requestId?: string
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

export const MATCH_REVIEW_PHASES = ['laning', 'mid', 'late'] as const

export type MatchReviewPhaseName = (typeof MATCH_REVIEW_PHASES)[number]

/**
 * 某一阶段的局势分析：结合经济走势、战斗、阵亡位置与资源，说明这一阶段双方在地图上做了什么
 */
export interface MatchReviewPhase {
  phase: MatchReviewPhaseName
  summary: string
}

export interface MatchReviewResult {
  summary: string

  /** 决定胜负的主要因素 */
  decidingFactors: string[]

  /** 按阶段的局势演变，按时间顺序 */
  phases: MatchReviewPhase[]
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
  outputTruncated: 'match-review-output-truncated',
  timeout: 'match-review-timeout'
} as const

export const MATCH_REVIEW_MIN_TIMEOUT_SECONDS = 30

export const MATCH_REVIEW_MAX_TIMEOUT_SECONDS = 3600

/**
 * 生成过程中主进程发送的进度事件
 */
export interface MatchReviewProgress {
  requestId: string
  reasoningChars: number
  contentChars: number
}
