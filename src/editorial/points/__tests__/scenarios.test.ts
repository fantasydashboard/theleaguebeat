import { describe, expect, it } from 'vitest'
import { finalWeekScenarios, type ScenarioBlock, type ScenarioInput } from '../scenarios'

const rec = (teamId: string, wins: number, losses: number) => ({ teamId, wins, losses, ties: 0 })
const ids = ['a', 'b', 'c', 'd', 'e', 'f']
const pointsFor = new Map([['a', 1500], ['b', 1450], ['c', 1400], ['d', 1380], ['e', 1300], ['f', 1200]])

// One week left. a 9-3, b 8-4, c 7-5, d 6-6, e 5-7, f 3-9.
// Top three make it, the top team gets a bye, last place goes down.
const base: ScenarioInput = {
  teams: ids.map((teamId) => ({ teamId })),
  records: [rec('a', 9, 3), rec('b', 8, 4), rec('c', 7, 5), rec('d', 6, 6), rec('e', 5, 7), rec('f', 3, 9)],
  games: [
    { homeTeamId: 'a', awayTeamId: 'f' },
    { homeTeamId: 'b', awayTeamId: 'e' },
    { homeTeamId: 'c', awayTeamId: 'd' },
  ],
  rules: { playoffs: { overall: 3 }, byes: { overall: 1 }, relegation: { overall: 1 } },
  pointsFor,
}

const block = (blocks: ScenarioBlock[] | null, own: 'win' | 'loss') => blocks?.find((b) => b.own === own)

describe('finalWeekScenarios', () => {
  const c = finalWeekScenarios(base, 'c', 'playoff')

  it('win alone', () => {
    expect(c).toContainEqual({ own: 'win', anyOf: [] })
  })

  it('own game is never a condition', () => {
    const all = (c ?? []).flatMap((b) => b.anyOf.flat())
    expect(all).not.toContainEqual({ kind: 'loses', teamId: 'd' })
  })

  it('points race after a loss', () => {
    expect(c).toContainEqual({ own: 'loss', anyOf: [[{ kind: 'ahead', teamId: 'd', lead: 20 }]] })
  })

  it('help from elsewhere', () => {
    const a = finalWeekScenarios(base, 'a', 'bye')
    expect(a).toContainEqual({ own: 'win', anyOf: [] })
    expect(a).toContainEqual({
      own: 'loss',
      anyOf: [[{ kind: 'loses', teamId: 'b' }], [{ kind: 'ahead', teamId: 'b', lead: 50 }]],
    })
  })

  it('stays up on points', () => {
    const x: ScenarioInput = {
      ...base,
      records: [rec('a', 9, 3), rec('b', 8, 4), rec('c', 7, 5), rec('d', 6, 6), rec('e', 4, 8), rec('f', 4, 8)],
      games: [
        { homeTeamId: 'e', awayTeamId: 'a' },
        { homeTeamId: 'f', awayTeamId: 'b' },
        { homeTeamId: 'c', awayTeamId: 'd' },
      ],
    }
    const e = finalWeekScenarios(x, 'e', 'safety')
    expect(block(e, 'loss')?.anyOf).toContainEqual([
      { kind: 'loses', teamId: 'f' },
      { kind: 'ahead', teamId: 'f', lead: 100 },
    ])
    expect(block(e, 'win')?.anyOf).toContainEqual([{ kind: 'ahead', teamId: 'f', lead: 100 }])
  })

  it('division rivals only', () => {
    const x: ScenarioInput = {
      ...base,
      teams: ids.map((teamId) => ({ teamId, divisionId: 'abc'.includes(teamId) ? '1' : '2' })),
      rules: { playoffs: { perDivision: 1 } },
    }
    const a = finalWeekScenarios(x, 'a', 'playoff') ?? []
    const named = a.flatMap((b) => b.anyOf.flat()).filter((l) => l.kind === 'ahead').map((l) => l.teamId)
    expect(named.length).toBeGreaterThan(0)
    expect(named.every((t) => 'bc'.includes(t))).toBe(true)
  })

  it('three-way tie', () => {
    const x: ScenarioInput = {
      teams: ['a', 'b', 'c', 'd'].map((teamId) => ({ teamId })),
      records: [rec('a', 9, 3), rec('b', 8, 4), rec('c', 9, 3), rec('d', 3, 9)],
      games: [
        { homeTeamId: 'a', awayTeamId: 'b' },
        { homeTeamId: 'c', awayTeamId: 'd' },
      ],
      rules: { playoffs: { overall: 1 } },
      pointsFor,
    }
    const a = finalWeekScenarios(x, 'a', 'playoff')
    expect(block(a, 'loss')?.anyOf).toContainEqual([
      { kind: 'loses', teamId: 'c' },
      { kind: 'ahead', teamId: 'b', lead: 50 },
      { kind: 'ahead', teamId: 'c', lead: 100 },
    ])
  })

  it('minimal only', () => {
    for (const t of ids) {
      for (const goal of ['playoff', 'bye', 'safety'] as const) {
        for (const b of finalWeekScenarios(base, t, goal) ?? []) {
          for (const s of b.anyOf) {
            for (const o of b.anyOf) {
              if (o === s) continue
              const sub = o.every((l) => s.some((m) => JSON.stringify(m) === JSON.stringify(l)))
              expect(sub).toBe(false)
            }
          }
        }
      }
    }
  })

  it('a tied game never breaks a listed combo', () => {
    // j and k play each other. A tie puts both at 7-5-1, above i at
    // 7-6, so "stay ahead of j and k on points" is no guarantee.
    const x: ScenarioInput = {
      teams: ['i', 'x', 'j', 'k'].map((teamId) => ({ teamId })),
      records: [rec('i', 7, 5), rec('x', 2, 10), rec('j', 7, 5), rec('k', 7, 5)],
      games: [{ homeTeamId: 'i', awayTeamId: 'x' }, { homeTeamId: 'j', awayTeamId: 'k' }],
      rules: { playoffs: { overall: 2 } },
      pointsFor: new Map([['i', 1500], ['x', 1000], ['j', 1400], ['k', 1300]]),
    }
    const lose = block(finalWeekScenarios(x, 'i', 'playoff'), 'loss')
    const combos = (lose?.anyOf ?? []).map((c) => c.map((l) => `${l.kind}:${l.teamId}`).sort().join(','))
    expect(combos).not.toContain('ahead:j,ahead:k')
  })

  it('decided', () => {
    expect(finalWeekScenarios(base, 'a', 'playoff')).toBeNull()
  })
})
