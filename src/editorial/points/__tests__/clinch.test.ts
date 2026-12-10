import { describe, expect, it } from 'vitest'
import { computeClinch, inSlot } from '../clinch'

const rec = (teamId: string, wins: number, losses: number) => ({ teamId, wins, losses, ties: 0 })

// Six teams, one week left, top three make it, last place goes down.
//   a 9-3  b 8-4  c 7-5  d 6-6  e 5-7  f 3-9
// Week 13: a-f, b-e, c-d.
const base = {
  teams: ['a', 'b', 'c', 'd', 'e', 'f'].map((teamId) => ({ teamId })),
  records: [rec('a', 9, 3), rec('b', 8, 4), rec('c', 7, 5), rec('d', 6, 6), rec('e', 5, 7), rec('f', 3, 9)],
  schedule: [
    { week: 13, homeTeamId: 'a', awayTeamId: 'f' },
    { week: 13, homeTeamId: 'b', awayTeamId: 'e' },
    { week: 13, homeTeamId: 'c', awayTeamId: 'd' },
  ],
  week: 12,
  regularSeasonEndWeek: 13,
  rules: { playoffs: { overall: 3 }, byes: { overall: 1 }, relegation: { overall: 1 } },
}

describe('computeClinch', () => {
  const r = computeClinch(base)!

  it('locks what no result can change', () => {
    expect(r.locks.get('a')!.playoff).toEqual({ clinched: true, eliminated: false })
    expect(r.locks.get('f')!.safety).toEqual({ clinched: false, eliminated: true }) // relegated
    expect(r.locks.get('e')!.playoff!.eliminated).toBe(true)
  })

  it('never calls a tie on record clinched', () => {
    // b is 8-4 and a is 9-3. If b wins and a loses, both finish 9-4 and
    // the bye goes to points. So a has NOT clinched the bye, and b is
    // not eliminated from it.
    expect(r.locks.get('a')!.bye!.clinched).toBe(false)
    expect(r.locks.get('b')!.bye!.eliminated).toBe(false)
  })

  it('finds "win and in" and "in with help"', () => {
    // c (7-5) plays d (6-6) for the last spot. A win puts c at 8-5,
    // out of d's reach. Lose, and both are 7-6: points decide, so a
    // loss is never a guarantee.
    const cPaths = r.paths.get('c')!.playoff!
    expect(cPaths[0]).toEqual({ wins: 1 })
    expect(cPaths.some((p) => p.wins === 0)).toBe(false)
    // a clinches the bye with a win, or with b losing.
    const aBye = r.paths.get('a')!.bye!
    expect(aBye).toContainEqual({ wins: 1 })
    expect(aBye).toContainEqual({ wins: 0, other: { teamId: 'b', maxWins: 0, games: 1 } })
  })

  it('gives up rather than guess when too many games remain', () => {
    const long = { ...base, regularSeasonEndWeek: 20,
      schedule: Array.from({ length: 8 }, (_, w) => base.schedule.map((g) => ({ ...g, week: 13 + w }))).flat() }
    expect(computeClinch(long)).toBeNull()
  })
})

describe('inSlot', () => {
  const t = (w: number, l: number, div = '') => ({ w, l, t: 0, div })
  const table = [t(9, 4), t(8, 5), t(8, 5), t(5, 8)]
  it('top slot: a tie on record goes the way winsTie says', () => {
    expect(inSlot(table, 1, { overall: 2 }, false, false, () => true)).toBe(true)
    expect(inSlot(table, 1, { overall: 2 }, false, false, () => false)).toBe(false)
  })
  it('bottom slot: winning the tie keeps you up', () => {
    const low = [t(9, 4), t(5, 8), t(5, 8)]
    expect(inSlot(low, 1, { overall: 1 }, true, false, () => true)).toBe(false)
    expect(inSlot(low, 1, { overall: 1 }, true, false, () => false)).toBe(true)
  })
})
