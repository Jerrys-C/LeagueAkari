import { describe, expect, it } from 'vitest'

import { SUMMONERS_RIFT_MAP_ID, mapDepth } from './map-zone'
import { computeLaneTrades, findAwayPlayers, summarizeMovement } from './positioning'
import type { TimelineEvent, TimelineFrame, TimelineParticipantFrame } from './timeline'

const SR = SUMMONERS_RIFT_MAP_ID

function participantFrame(
  participantId: number,
  overrides: Partial<TimelineParticipantFrame> = {}
): TimelineParticipantFrame {
  return {
    participantId,
    totalGold: 0,
    xp: 0,
    level: 1,
    minionsKilled: 0,
    jungleMinionsKilled: 0,
    ...overrides
  }
}

function frame(minute: number, participants: TimelineParticipantFrame[]): TimelineFrame {
  return {
    timestamp: minute * 60_000,
    events: [],
    participantFrames: Object.fromEntries(participants.map((p) => [p.participantId, p]))
  }
}

describe('mapDepth', () => {
  it('measures depth from each team perspective', () => {
    expect(mapDepth({ x: 500, y: 500 }, 100, SR)).toBe(0.03)
    expect(mapDepth({ x: 500, y: 500 }, 200, SR)).toBe(0.97)
    expect(mapDepth({ x: 500, y: 500 }, 100, 12)).toBeNull()
  })
})

describe('summarizeMovement', () => {
  it('merges consecutive samples in the same zone', () => {
    const frames = [0, 1, 2, 3].map((minute) =>
      frame(minute, [
        participantFrame(1, {
          position:
            minute === 0
              ? { x: 500, y: 500 }
              : minute < 3
                ? { x: 1000, y: 9000 }
                : { x: 4500, y: 10000 }
        })
      ])
    )

    expect(summarizeMovement(frames, 1, 100, SR)).toBe('0 own-base, 1 top-lane, 3 top-river')
  })
})

describe('computeLaneTrades', () => {
  it('reports per-minute damage and health, skipping minutes without damage', () => {
    const stats = (damage: number, health: number) => ({
      damageStats: { totalDamageDoneToChampions: damage },
      championStats: { health, healthMax: 600 }
    })
    const frames = [
      frame(0, [participantFrame(1, stats(0, 600)), participantFrame(6, stats(0, 600))]),
      frame(1, [participantFrame(1, stats(0, 600)), participantFrame(6, stats(0, 600))]),
      frame(2, [participantFrame(1, stats(250, 540)), participantFrame(6, stats(90, 300))])
    ]

    expect(computeLaneTrades(frames, 1, 6)).toEqual([[2, 250, 90, 90, 50]])
    expect(computeLaneTrades(frames, 1, null)).toBeNull()
  })

  it('is unavailable without detailed frame stats', () => {
    const frames = [
      frame(0, [participantFrame(1), participantFrame(6)]),
      frame(1, [participantFrame(1), participantFrame(6)])
    ]

    expect(computeLaneTrades(frames, 1, 6)).toBeNull()
  })
})

describe('findAwayPlayers', () => {
  it('lists far away players with their zone and marks recently dead players', () => {
    const frames = [
      frame(20, [
        participantFrame(1, { position: { x: 9800, y: 4400 } }),
        participantFrame(2, { position: { x: 13800, y: 1200 } }),
        participantFrame(3, { position: { x: 9500, y: 4300 } })
      ])
    ]
    const killEvents: TimelineEvent[] = [
      { type: 'CHAMPION_KILL', timestamp: 19.8 * 60_000, victimId: 3 }
    ]

    const away = findAwayPlayers(
      { mapId: SR, frames, killEvents, teamIdOf: () => 100 },
      20 * 60_000,
      { x: 9866, y: 4414 },
      [1, 2, 3]
    )

    expect(away).toEqual([
      { id: 2, zone: 'bot-lane', dead: false },
      { id: 3, zone: null, dead: true }
    ])
  })
})
