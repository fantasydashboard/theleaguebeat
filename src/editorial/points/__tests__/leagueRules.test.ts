import { describe, expect, it } from 'vitest'
import {
  describeRules,
  effectiveRules,
  seasonOutcomes,
  zoneOf,
  type LeagueRules,
  type RuleTeam,
} from '../leagueRules'
import { computePlayoffOdds, formatOdds } from '../playoffOdds'

const team = (teamId: string, divisionId: string | undefined, wins: number, losses: number, pointsFor = 1000): RuleTeam =>
  ({ teamId, divisionId, wins, losses, ties: 0, pointsFor })

// League of Record's shape: two divisions of five.
const RECORD: LeagueRules = {
  playoffs: { perDivision: 3 },
  byes: { perDivision: 1 },
  relegation: { perDivision: 1, to: 'Futures Football League' },
}
const FUTURES: LeagueRules = {
  playoffs: { overall: 6 },
  byes: { overall: 2 },
  relegation: { overall: 2 },
  promotion: { overall: 1, to: 'League of Record' },
}

const divisional = [
  team('e1', 'E', 10, 2), team('e2', 'E', 8, 4), team('e3', 'E', 7, 5), team('e4', 'E', 6, 6), team('e5', 'E', 5, 7),
  // The West is weaker: its third-place team is worse than the East's
  // fourth, and still makes it. That is the whole point of the rule.
  team('w1', 'W', 9, 3), team('w2', 'W', 6, 6, 1200), team('w3', 'W', 5, 7), team('w4', 'W', 3, 9), team('w5', 'W', 2, 10),
]

describe('seasonOutcomes', () => {
  it('takes the top three in EACH division, not the top six overall', () => {
    const o = seasonOutcomes(divisional, RECORD)
    const inField = [...o].filter(([, v]) => v.playoff).map(([k]) => k).sort()
    expect(inField).toEqual(['e1', 'e2', 'e3', 'w1', 'w2', 'w3'])
    expect(o.get('e4')!.playoff).toBe(false)
  })

  it('gives byes to division winners and relegates each division\'s last', () => {
    const o = seasonOutcomes(divisional, RECORD)
    expect([...o].filter(([, v]) => v.bye).map(([k]) => k).sort()).toEqual(['e1', 'w1'])
    expect([...o].filter(([, v]) => v.relegated).map(([k]) => k).sort()).toEqual(['e5', 'w5'])
    expect(zoneOf(o.get('e5')!)).toBe('relegation')
  })

  it('runs a flat league overall, with promotion off the top', () => {
    const flat = Array.from({ length: 12 }, (_, i) => team(`t${i}`, undefined, 12 - i, i))
    const o = seasonOutcomes(flat, FUTURES)
    expect([...o].filter(([, v]) => v.playoff).length).toBe(6)
    expect(o.get('t0')).toEqual({ playoff: true, bye: true, relegated: false, promoted: true })
    expect([...o].filter(([, v]) => v.relegated).map(([k]) => k).sort()).toEqual(['t10', 't11'])
  })

  it('breaks a tied record on points for', () => {
    const tied = [team('a', undefined, 6, 6, 1100), team('b', undefined, 6, 6, 1300)]
    const o = seasonOutcomes(tied, { playoffs: { overall: 1 } })
    expect(o.get('b')!.playoff).toBe(true)
    expect(o.get('a')!.playoff).toBe(false)
  })

  it('treats a per-division rule as overall when the league has no divisions', () => {
    const flat = [team('a', undefined, 9, 3), team('b', undefined, 5, 7)]
    const o = seasonOutcomes(flat, { playoffs: { perDivision: 1 } })
    expect(o.get('a')!.playoff).toBe(true)
    expect(o.get('b')!.playoff).toBe(false)
  })
})

describe('effectiveRules', () => {
  it('prefers the admin rules and falls back to the platform cutoff', () => {
    expect(effectiveRules(RECORD, 6)).toBe(RECORD)
    expect(effectiveRules(null, 6)).toEqual({ playoffs: { overall: 6 } })
    expect(effectiveRules({}, undefined)).toBeUndefined()
  })
})

describe('describeRules', () => {
  it('says League of Record\'s rules in plain words', () => {
    expect(describeRules(RECORD, true)).toBe(
      'The top three in each division make the playoffs. ' +
        'The top team in each division gets a first-round bye. ' +
        'The last-place team in each division is relegated to Futures Football League.',
    )
  })
  it('says the Futures rules in plain words', () => {
    expect(describeRules(FUTURES, false)).toBe(
      'The top six make the playoffs. The top two get a first-round bye. ' +
        'The top team overall in the regular season is promoted to League of Record. ' +
        'The bottom two are relegated.',
    )
  })
})

describe('computePlayoffOdds', () => {
  // Four teams, one playoff spot, week 2 of 3. A and B are 2-0 and
  // meet in week 3; C and D are 0-2 and cannot catch them.
  const teams = ['a', 'b', 'c', 'd'].map((teamId) => ({ teamId }))
  const schedule = [
    { week: 1, homeTeamId: 'a', awayTeamId: 'c' }, { week: 1, homeTeamId: 'b', awayTeamId: 'd' },
    { week: 2, homeTeamId: 'a', awayTeamId: 'd' }, { week: 2, homeTeamId: 'b', awayTeamId: 'c' },
    { week: 3, homeTeamId: 'a', awayTeamId: 'b' }, { week: 3, homeTeamId: 'c', awayTeamId: 'd' },
  ]
  const weeklyScores = [
    { teamId: 'a', week: 1, points: 120 }, { teamId: 'c', week: 1, points: 90 },
    { teamId: 'b', week: 1, points: 118 }, { teamId: 'd', week: 1, points: 95 },
    { teamId: 'a', week: 2, points: 121 }, { teamId: 'd', week: 2, points: 92 },
    { teamId: 'b', week: 2, points: 119 }, { teamId: 'c', week: 2, points: 94 },
  ]
  const records = [
    { teamId: 'a', wins: 2, losses: 0, ties: 0 }, { teamId: 'b', wins: 2, losses: 0, ties: 0 },
    { teamId: 'c', wins: 0, losses: 2, ties: 0 }, { teamId: 'd', wins: 0, losses: 2, ties: 0 },
  ]
  const input = {
    teams, records, weeklyScores, schedule, week: 2, regularSeasonEndWeek: 3,
    rules: { playoffs: { overall: 1 } }, iterations: 2000,
  }

  it('shuts out teams that cannot get there, and splits a straight shootout', () => {
    const { now } = computePlayoffOdds(input)
    expect(now.get('c')!.playoff).toBe(0)
    expect(now.get('d')!.playoff).toBe(0)
    expect(now.get('a')!.playoff + now.get('b')!.playoff).toBeCloseTo(1, 5)
    expect(now.get('a')!.playoff).toBeGreaterThan(0.35)
    expect(now.get('a')!.playoff).toBeLessThan(0.65)
  })

  it('rewinds the table a week for the "before" odds', () => {
    const { before } = computePlayoffOdds(input)
    // A week earlier C and D were 0-1 with two to play: not yet out.
    expect(before!.get('c')!.playoff).toBeGreaterThan(0)
  })

  it('is deterministic', () => {
    expect(computePlayoffOdds(input).now.get('a')).toEqual(computePlayoffOdds(input).now.get('a'))
  })
})

describe('formatOdds', () => {
  it('never claims certainty it cannot have', () => {
    expect(formatOdds(1)).toBe('>99%')
    expect(formatOdds(0.997)).toBe('>99%')
    expect(formatOdds(0.004)).toBe('<1%')
    expect(formatOdds(0)).toBe('<1%')
    expect(formatOdds(0.78)).toBe('78%')
  })
})
