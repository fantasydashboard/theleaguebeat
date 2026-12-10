import { describe, it, expect } from 'vitest'
import { buildWeeklyIssue } from '../buildWeeklyIssue'
import { deckFromIssue } from '../toSlides'
import type { PointsPowerRow } from '@/editorial/points/powerScore'
import type { LeagueTransaction } from '@/editorial/transactions/types'
import type { IssueResult } from '../types'
import { formatResultScore, formatResultMargin } from '../types'

const power = (spec: [string, number][], weeksPlayed = 5): PointsPowerRow[] =>
  spec.map(([teamId, score], i) => ({
    teamId,
    score,
    components: { allPlay: 0, scoring: 0, record: 0, recent: 0 },
    allPlayWins: (spec.length - 1) * weeksPlayed - i * weeksPlayed,
    allPlayLosses: i * weeksPlayed,
    allPlayTies: 0,
    pointsPerWeek: 120 - i * 4,
    weeksPlayed,
  }))

// The Issue consumes a normalised result, not a platform matchup —
// `render` is what tells it whether 141.2 wants a decimal or 7-3-1
// wants a record. Football is 'points'.
const final = (
  id: string, home: string, away: string, hp: number, ap: number,
): IssueResult => ({
  id, homeTeamId: home, awayTeamId: away, status: 'final',
  homeScore: hp, awayScore: ap, render: 'points',
})

const base = {
  leagueName: 'League of Record',
  season: 2026,
  week: 5,
  teamName: (id: string) => `Team ${id}`,
}

const six = power([['a', 90], ['b', 80], ['c', 70], ['d', 60], ['e', 50], ['f', 40]])

describe('buildWeeklyIssue', () => {
  it('leads with what happened, named and numbered', () => {
    // Week one is when people look hardest and when a ranking is least
    // earned. The lead is therefore a result, not a verdict.
    const issue = buildWeeklyIssue({
      ...base,
      power: six,
      results: [final('1', 'a', 'b', 141.2, 98.4), final('2', 'c', 'd', 101, 99)],
    })!
    expect(issue.sections[0].id).toBe('results')
    expect(issue.sections[0].headline).toBe('Team a put up 141.2.')
    expect(issue.sections[0].support).toContain('Team c')
    expect(issue.sections[0].support).toContain('by 2')
  })

  it('names its evidence, and says how thin it is in week one', () => {
    // The board once claimed "preseason" six weeks in. An issue that
    // states what it ran on cannot do that.
    const wk1 = buildWeeklyIssue({ ...base, week: 1, power: power([['a', 90], ['b', 80], ['c', 70], ['d', 60]], 1) })!
    expect(wk1.basis).toContain('1 week played')
    const rankings = wk1.sections.find((s) => s.id === 'power-rankings')!
    expect(rankings.support).toMatch(/projection is carrying most of this/)

    const wk6 = buildWeeklyIssue({ ...base, week: 6, power: six })!
    expect(wk6.sections.find((s) => s.id === 'power-rankings')!.support)
      .not.toMatch(/carrying most of this/)
  })

  it('shows movement only when a team actually moved', () => {
    // "+0" beside every name is noise that trains people to stop
    // reading the column.
    const issue = buildWeeklyIssue({
      ...base, power: six,
      previousPowerRank: (id) => (id === 'c' ? 6 : { a: 1, b: 2, d: 4, e: 5, f: 3 }[id]),
    })!
    const cards = issue.sections.find((s) => s.id === 'power-rankings')!.cards!
    expect(cards.find((c) => c.teamId === 'a')!.movement).toBeUndefined()
    expect(cards.find((c) => c.teamId === 'c')!.movement).toEqual({
      places: 3, label: 'since last week',
    })
  })

  it('withholds the luck verdict until there is enough season to read it', () => {
    // Two weeks of a fluke schedule is not "riding luck", it is two
    // weeks. The threshold lives in luck.ts and this proves the issue
    // honours it.
    const records = [
      { teamId: 'a', wins: 0, losses: 0, ties: 0 }, // best on power, worst record
      { teamId: 'b', wins: 0, losses: 0, ties: 0 },
      { teamId: 'c', wins: 0, losses: 0, ties: 0 },
      { teamId: 'd', wins: 0, losses: 0, ties: 0 },
      { teamId: 'e', wins: 0, losses: 0, ties: 0 },
      { teamId: 'f', wins: 0, losses: 0, ties: 0 },
    ]
    const flip = (n: number) =>
      records.map((r, i) => ({ ...r, wins: i, losses: n - i })) // record inverts power

    const early = buildWeeklyIssue({ ...base, week: 2, power: power([['a', 90], ['b', 80], ['c', 70], ['d', 60], ['e', 50], ['f', 40]], 2), records: flip(2) })!
    expect(JSON.stringify(early.sections)).not.toMatch(/record flatters|Better than their record/)

    const later = buildWeeklyIssue({ ...base, week: 5, power: six, records: flip(5) })!
    expect(JSON.stringify(later.sections)).toMatch(/record flatters|Better than their record/)
  })

  it('gives each side of a trade its own line', () => {
    // A trade is argued about one side at a time, and "what they got"
    // is the sentence people actually say.
    // Deliberately lopsided, 1-for-2. A 1-for-1 would read identically
    // whichever side the builder attributed the players to, and would
    // prove nothing about who got what.
    const trade: LeagueTransaction = {
      id: 't1', platform: 'sleeper', kind: 'trade', timestamp: 1, week: 6,
      teamIds: ['a', 'b'],
      movements: [
        { playerId: '1', playerName: 'Bijan Robinson', toTeamId: 'a', fromTeamId: 'b' },
        { playerId: '2', playerName: 'Puka Nacua', toTeamId: 'b', fromTeamId: 'a' },
        { playerId: '3', playerName: 'Jaylen Waddle', toTeamId: 'b', fromTeamId: 'a' },
      ],
    }
    const issue = buildWeeklyIssue({ ...base, power: six, transactions: [trade] })!
    const trades = issue.sections.find((s) => s.id === 'trades')!
    expect(trades.rows).toHaveLength(2)
    const a = trades.rows!.find((r) => r.label === 'Team a')!
    const b = trades.rows!.find((r) => r.label === 'Team b')!
    expect(a.sub).toBe('Got Bijan Robinson')
    expect(b.sub).toContain('Puka Nacua')
    expect(b.sub).toContain('Jaylen Waddle')
  })

  it('carries the wire that just ran, and says which week it was', () => {
    // Claims answering week 5's results process on the Wednesday inside
    // week 6. Filtering the wire to the issue's own week would show
    // LAST Wednesday's claims — a week stale, and unmarked.
    const claim = (id: string, week: number, name: string, bid: number): LeagueTransaction => ({
      // Timestamp has to agree with the week: the wire groups by the
      // run that SETTLED, and `timestamp: week` put every fixture
      // inside the same millisecond-wide day.
      id, platform: 'sleeper', kind: 'faab-add', timestamp: week * 7 * 86_400_000, week,
      teamIds: ['a'], faabBid: bid,
      movements: [{ playerId: id, playerName: name, toTeamId: 'a', fromTeamId: 'waivers' }],
    })
    const issue = buildWeeklyIssue({
      ...base, week: 5, power: six,
      transactions: [claim('old', 5, 'Last Week Guy', 3), claim('new', 6, 'This Week Guy', 44)],
    })!
    const wire = issue.sections.find((s) => s.id === 'the-wire')!
    expect(wire.rows!.map((r) => r.label)).toEqual(['This Week Guy'])
    expect(wire.headline).toBe('$44 changed hands.')
    expect(wire.support).toContain('Week 6 claims.')

    // And nothing else. The issue covering week 5 publishes on the
    // Tuesday of week 6, BEFORE waivers run — so falling back to the
    // issue's own week reprinted claims everyone had already seen,
    // days late and labelled as news. A wire with nothing new is a
    // wire that waits.
    const tuesday = buildWeeklyIssue({
      ...base, week: 5, power: six,
      transactions: [claim('old', 5, 'Last Week Guy', 3)],
    })!
    expect(tuesday.sections.find((s) => s.id === 'the-wire')).toBeUndefined()

    // A stale or finished season must not reach forward either: a real
    // 2025 league put week 17's playoff claims under a week 14
    // headline.
    const stale = buildWeeklyIssue({
      ...base, week: 5, power: six,
      transactions: [claim('far', 17, 'Playoff Guy', 44)],
    })!
    expect(stale.sections.find((s) => s.id === 'the-wire')).toBeUndefined()
  })

  it('offers no trades section in a week nobody traded', () => {
    const issue = buildWeeklyIssue({ ...base, power: six, transactions: [] })!
    expect(issue.sections.find((s) => s.id === 'trades')).toBeUndefined()
  })

  it('runs the playoff picture only when the bubble is within reach', () => {
    // Gated on the RACE being close, not on a week number. A table
    // settled by week nine has no picture to describe, and a scramble
    // in week twelve very much does.
    const records = (pcts: number[]) =>
      pcts.map((w, i) => ({ teamId: 'abcdef'[i], wins: w, losses: 10 - w, ties: 0 }))

    const settled = buildWeeklyIssue({
      ...base, week: 10, regularSeasonEndWeek: 13, playoffCutoff: 4,
      power: six, records: records([10, 9, 8, 7, 1, 0]),
    })!
    expect(settled.sections.find((s) => s.id === 'playoff-picture')).toBeUndefined()

    const scramble = buildWeeklyIssue({
      ...base, week: 10, regularSeasonEndWeek: 13, playoffCutoff: 4,
      power: six, records: records([8, 7, 6, 5, 5, 4]),
    })!
    const race = scramble.sections.find((s) => s.id === 'playoff-picture')!
    // e and d are both 5-5: level on record, e out on the tiebreak.
    expect(race.headline).toBe('Team e are level with Team d for the last spot, and out on points.')
    expect(race.support).toContain('3 weeks left')
    expect(race.support).toContain('The top four make the playoffs.')
  })

  it('counts each team\'s own distance from the line, not the bubble\'s', () => {
    // Every team outside the field used to read "1 back", whatever its
    // record: one gap, computed at the bubble, was printed on every row.
    const records = (wins: number[]) =>
      wins.map((w, i) => ({ teamId: 'abcdef'[i], wins: w, losses: 10 - w, ties: 0 }))
    const issue = buildWeeklyIssue({
      ...base, week: 10, regularSeasonEndWeek: 13, playoffCutoff: 4,
      power: six, records: records([8, 7, 6, 6, 5, 3]),
    })!
    const race = issue.sections.find((s) => s.id === 'playoff-picture')!
    const sub = (label: string) => race.rows!.find((r) => r.label === label)!.sub
    expect(sub('Team e')).toBe('1 back')
    expect(sub('Team f')).toBe('3 back')
    expect(sub('Team d')).toBe('In')
  })

  it('draws the race division by division under per-division rules', () => {
    const records = [
      { teamId: 'a', wins: 9, losses: 1, ties: 0 }, { teamId: 'b', wins: 7, losses: 3, ties: 0 },
      { teamId: 'c', wins: 6, losses: 4, ties: 0 }, { teamId: 'd', wins: 5, losses: 5, ties: 0 },
      { teamId: 'e', wins: 3, losses: 7, ties: 0 }, { teamId: 'f', wins: 1, losses: 9, ties: 0 },
    ]
    const division: Record<string, string> = { a: '1', c: '1', e: '1', b: '2', d: '2', f: '2' }
    const issue = buildWeeklyIssue({
      ...base, week: 10, regularSeasonEndWeek: 13, power: six, records,
      rules: { playoffs: { perDivision: 2 }, byes: { perDivision: 1 }, relegation: { perDivision: 1, to: 'The Minors' } },
      divisions: [{ id: '1', name: 'East' }, { id: '2', name: 'West' }],
      teamDivision: (id) => division[id],
    })!
    const race = issue.sections.find((s) => s.id === 'playoff-picture')!
    expect(race.rows!.map((r) => `${r.group}:${r.label}:${r.zone ?? 'out'}`)).toEqual([
      'East:Team a:bye', 'East:Team c:playoff', 'East:Team e:relegation',
      'West:Team b:bye', 'West:Team d:playoff', 'West:Team f:relegation',
    ])
    expect(race.support).toContain('relegated to The Minors')
  })

  it('keeps the playoff picture out of a week where the season is young', () => {
    const early = buildWeeklyIssue({
      ...base, week: 4, regularSeasonEndWeek: 13, playoffCutoff: 4,
      power: six, records: [{ teamId: 'a', wins: 3, losses: 1, ties: 0 }],
    })!
    expect(early.sections.find((s) => s.id === 'playoff-picture')).toBeUndefined()
  })

  it('returns null rather than publishing an issue about nothing', () => {
    expect(buildWeeklyIssue({ ...base, power: [] })).toBeNull()
  })

  it('presents each section as its own clip', () => {
    const issue = buildWeeklyIssue({
      ...base, power: six,
      results: [final('1', 'a', 'b', 141.2, 98.4)],
    })!
    expect(deckFromIssue(issue, { only: 'power-rankings' })!.title).toBe('Power rankings')
    expect(deckFromIssue(issue, { only: 'results' })!.title).toBe('The week')

    // Counted down, one team per slide, in both formats.
    for (const format of ['landscape', 'vertical'] as const) {
      const deck = deckFromIssue(issue, { only: 'power-rankings', format })!
      const ranks = deck.slides.filter((s) => s.kind === 'team-card').map((s) => (s as { rank: number }).rank)
      expect(ranks).toEqual([6, 5, 4, 3, 2, 1])
    }
  })
})

describe('the scoreline', () => {
  it('rounds before formatting, on the half', () => {
    // toFixed(1) alone disagrees with round-then-fix on every exact
    // half — 151.95 has no float representation and lands a hair
    // below, printing "151.9" where the margin beside it says 152.0.
    // 1,000 disagreements between 0 and 250 at hundredth steps.
    const r: IssueResult = {
      id: 'x', homeTeamId: 'a', awayTeamId: 'b', status: 'final',
      homeScore: 151.95, awayScore: 100.05, render: 'points',
    }
    expect(formatResultScore(r)).toBe('152.0 – 100.1')
  })

  it('writes a category week as a record, not a decimal', () => {
    const r: IssueResult = {
      id: 'x', homeTeamId: 'a', awayTeamId: 'b', status: 'final',
      homeScore: 7, awayScore: 3, ties: 1, render: 'categories',
    }
    expect(formatResultScore(r)).toBe('7-3-1')
    expect(formatResultMargin(r)).toBe('by 4 categories')
  })

  it('says "by 1 category", singular', () => {
    const r: IssueResult = {
      id: 'x', homeTeamId: 'a', awayTeamId: 'b', status: 'final',
      homeScore: 6, awayScore: 5, render: 'categories',
    }
    expect(formatResultMargin(r)).toBe('by 1 category')
  })
})

describe('the upset section', () => {
  // Board before the week: a=1 … f=6, a six-team field, so the upset
  // gap is three spots and the heist gap five.
  const boardBefore = (id: string) => ({ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 }[id])
  const withBoard = { ...base, power: six, previousPowerRank: boardBefore }

  it('names the climb, in spots, with the scoreline', () => {
    const issue = buildWeeklyIssue({
      ...withBoard,
      results: [final('1', 'e', 'b', 121.4, 110.1)],   // No. 5 over No. 2
    })!
    const upset = issue.sections.find((s) => s.id === 'upset')!
    expect(upset.eyebrow).toBe('The upset')
    expect(upset.headline).toBe('No. 5 took down No. 2.')
    expect(upset.support).toContain('3 spots below')
    // NO ROWS. Every upset is already a row in the results section,
    // with the same ranks and the same score, one screen above — and
    // the lead one is this section's headline as well. Three prints of
    // one result is the page losing its place, not emphasis.
    expect(upset.rows).toBeUndefined()
  })

  it('gives a second upset a clause, never a duplicate row', () => {
    const issue = buildWeeklyIssue({
      ...withBoard,
      results: [
        final('1', 'e', 'b', 121.4, 110.1),   // No. 5 over No. 2
        final('2', 'f', 'a', 130.0, 118.2),   // No. 6 over No. 1
      ],
    })!
    const upset = issue.sections.find((s) => s.id === 'upset')!
    expect(upset.rows).toBeUndefined()
    // The bigger climb leads (No. 6 over No. 1, five spots), so the
    // smaller one is the clause.
    expect(upset.headline).toBe('No. 6 took down No. 1.')
    expect(upset.support).toContain('No. 5 Team e did it to No. 2 Team b too')
  })

  it('escalates the eyebrow for a climb from the bottom', () => {
    const issue = buildWeeklyIssue({
      ...withBoard,
      results: [final('1', 'f', 'a', 130.0, 118.2)],   // No. 6 over No. 1
    })!
    expect(issue.sections.find((s) => s.id === 'upset')!.eyebrow).toBe('The heist')
  })

  it('prints nothing when neighbours trade places', () => {
    // The objection to ranking-based upsets was that No. 2 over No. 1
    // would qualify. The threshold is what stops it.
    const issue = buildWeeklyIssue({
      ...withBoard,
      results: [final('1', 'b', 'a', 121, 110)],
    })!
    expect(issue.sections.find((s) => s.id === 'upset')).toBeUndefined()
  })

  it('stays out of issues with no board from before the week', () => {
    // Week one has nothing to be upset against.
    const issue = buildWeeklyIssue({
      ...base,
      power: six,
      results: [final('1', 'e', 'b', 121.4, 110.1)],
    })!
    expect(issue.sections.find((s) => s.id === 'upset')).toBeUndefined()
  })
})

describe('what it takes', () => {
  // Six teams, one week left; top three make it, last goes down.
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((teamId, i) => ({
    teamId, score: 90 - i * 10, weeksPlayed: 12,
  })) as unknown as Parameters<typeof buildWeeklyIssue>[0]['power']
  const records = [
    { teamId: 'a', wins: 9, losses: 3, ties: 0 }, { teamId: 'b', wins: 8, losses: 4, ties: 0 },
    { teamId: 'c', wins: 7, losses: 5, ties: 0 }, { teamId: 'd', wins: 6, losses: 6, ties: 0 },
    { teamId: 'e', wins: 5, losses: 7, ties: 0 }, { teamId: 'f', wins: 3, losses: 9, ties: 0 },
  ]
  const schedule = [
    { week: 13, homeTeamId: 'a', awayTeamId: 'f' },
    { week: 13, homeTeamId: 'b', awayTeamId: 'e' },
    { week: 13, homeTeamId: 'c', awayTeamId: 'd' },
  ]
  const issue = buildWeeklyIssue({
    leagueName: 'Test', season: 2026, week: 12, regularSeasonEndWeek: 13,
    power: six, records, schedule,
    rules: { playoffs: { overall: 3 }, relegation: { overall: 1 } },
    teamName: (id) => `Team ${id}`,
  })!

  const weeklyScores = [['a', 1500], ['b', 1450], ['c', 1400], ['d', 1380], ['e', 1300], ['f', 1200]]
    .map(([teamId, points]) => ({ teamId: teamId as string, week: 1, points: points as number }))
  const withScores = buildWeeklyIssue({
    leagueName: 'Test', season: 2026, week: 12, regularSeasonEndWeek: 13,
    power: six, records, schedule, weeklyScores,
    rules: { playoffs: { overall: 3 }, relegation: { overall: 1 } },
    teamName: (id) => `Team ${id}`,
  })!
  const takes = (i: typeof issue) => i.sections.find((s) => s.id === 'what-it-takes')!
  const row = (i: typeof issue, label: string) => takes(i).rows!.find((r) => r.label === label)!

  it('one row per open team, each with cards', () => {
    expect(takes(withScores).rows!.map((r) => r.label).sort()).toEqual(['Team c', 'Team d'])
    const card = row(withScores, 'Team c').scenarios![0]
    expect(card.heading).toBe('Clinches a playoff spot with')
    expect(card.blocks).toContainEqual({ own: 'Win', anyOf: [] })
    expect(card.blocks).toContainEqual({
      own: 'Lose',
      anyOf: [[{ before: 'Stay ahead of ', team: 'Team d', after: ' in total points (lead: 20.00)' }]],
    })
  })

  it('viewer first', () => {
    const mine = buildWeeklyIssue({
      leagueName: 'Test', season: 2026, week: 12, regularSeasonEndWeek: 13,
      power: six, records, schedule, weeklyScores, viewerTeamId: 'd',
      rules: { playoffs: { overall: 3 }, relegation: { overall: 1 } },
      teamName: (id) => `Team ${id}`,
    })!
    expect(takes(mine).rows![0].label).toBe('Team d (You)')
  })

  it('no lead without scores', () => {
    const lose = row(issue, 'Team c').scenarios![0].blocks.find((b) => b.own === 'Lose')!
    expect(lose.anyOf[0][0].after).toBe(' in total points')
  })

  it('relegation heading', () => {
    const low = buildWeeklyIssue({
      leagueName: 'Test', season: 2026, week: 12, regularSeasonEndWeek: 13,
      power: six, weeklyScores,
      records: records.map((r) => (r.teamId === 'e' || r.teamId === 'f' ? { ...r, wins: 4, losses: 8 } : r)),
      schedule: [
        { week: 13, homeTeamId: 'e', awayTeamId: 'a' },
        { week: 13, homeTeamId: 'f', awayTeamId: 'b' },
        { week: 13, homeTeamId: 'c', awayTeamId: 'd' },
      ],
      rules: { playoffs: { overall: 3 }, relegation: { overall: 1 } },
      teamName: (id) => `Team ${id}`,
    })!
    expect(row(low, 'Team e').scenarios!.map((c) => c.heading)).toContain('Stays up with')
  })

  it('earlier weeks use paths', () => {
    const early = buildWeeklyIssue({
      leagueName: 'Test', season: 2026, week: 12, regularSeasonEndWeek: 14,
      power: six, records, weeklyScores,
      schedule: [13, 14].flatMap((week) => schedule.map((g) => ({ ...g, week }))),
      rules: { playoffs: { overall: 3 }, relegation: { overall: 1 } },
      teamName: (id) => `Team ${id}`,
    })!
    const card = row(early, 'Team c').scenarios!.find((c) => c.heading === 'Clinches a playoff spot with')!
    expect(card.blocks[0]).toEqual({ own: 'Win either game', anyOf: [] })
  })

  it('fallback never claims a count it did not check', () => {
    // Two weeks left, one spot, three teams at 10-2. a needs BOTH b and
    // c to drop a game: no path of own wins plus one other team.
    const ids = ['a', 'b', 'c', 'd', 'e', 'f']
    const crowd = buildWeeklyIssue({
      leagueName: 'Test', season: 2026, week: 12, regularSeasonEndWeek: 14,
      power: six,
      records: ids.map((teamId) => ({ teamId, wins: 'abc'.includes(teamId) ? 10 : 2, losses: 'abc'.includes(teamId) ? 2 : 10, ties: 0 })),
      schedule: [13, 14].flatMap((week) => [
        { week, homeTeamId: 'a', awayTeamId: 'd' },
        { week, homeTeamId: 'b', awayTeamId: 'e' },
        { week, homeTeamId: 'c', awayTeamId: 'f' },
      ]),
      rules: { playoffs: { overall: 1 } },
      teamName: (id) => `Team ${id}`,
    })!
    const card = row(crowd, 'Team a').scenarios![0]
    expect(card.fallback).toBe('Still alive, but needs help from other results.')
  })

  it('a big final week uses the quick paths', () => {
    // Eighteen teams, nine games: past the exact search's page budget.
    const ids = Array.from({ length: 18 }, (_, k) => `t${k}`)
    const power = ids.map((teamId, i) => ({ teamId, score: 90 - i, weeksPlayed: 12 })) as unknown as typeof six
    const big = buildWeeklyIssue({
      leagueName: 'Test', season: 2026, week: 12, regularSeasonEndWeek: 13,
      power,
      records: ids.map((teamId, k) => ({ teamId, wins: k === 0 ? 9 : k === 1 ? 8 : 2, losses: k === 0 ? 3 : k === 1 ? 4 : 10, ties: 0 })),
      schedule: Array.from({ length: 9 }, (_, g) => ({ week: 13, homeTeamId: ids[g], awayTeamId: ids[17 - g] })),
      rules: { playoffs: { overall: 1 } },
      teamName: (id) => `Team ${id}`,
    })!
    const blocks = row(big, 'Team t0').scenarios![0].blocks
    expect(blocks.some((b) => b.own === 'Lose')).toBe(false)
  })

  it('settled line kept', () => {
    const sec = takes(issue)
    expect(sec.support).toContain('Team a and Team b are in.')
    expect(sec.support).toContain('Team f are relegated.')
  })

  it('marks proven locks on the race', () => {
    const race = issue.sections.find((s) => s.id === 'playoff-picture')!
    const sub = (label: string) => race.rows!.find((r) => r.label === label)!.sub
    expect(sub('Team a')).toBe('Clinched')
    expect(sub('Team f')).toContain('Relegated')
    expect(sub('Team e')).toBe('Eliminated')
  })
})
