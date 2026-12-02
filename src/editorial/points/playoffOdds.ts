/**
 * Playoff odds, and how far they moved in a week.
 *
 * The rest of the regular season is played out many times. Each team's
 * weekly score is a normal draw around what it has scored so far,
 * shrunk toward the league average while the sample is small, with a
 * spread measured from the league's own weeks. Every simulated season
 * is then run through the league's rules (see leagueRules), which is
 * what makes "top three in each division" and relegation come out
 * right instead of a flat top-six.
 *
 * "Last week" is the SAME model run on the table as it stood a week
 * ago: records and points without the covered week, strengths measured
 * without it, and the covered week's games put back on the schedule.
 * Comparing two different models would report a change of model as a
 * week of football (the bug that once moved every power-ranking arrow).
 *
 * Deterministic: a seeded generator, so a page reload does not reshuffle
 * the numbers.
 */
import { seasonOutcomes, type LeagueRules, type RuleTeam } from './leagueRules'

export interface OddsGame {
  week: number
  homeTeamId: string
  awayTeamId: string
}

export interface OddsWeeklyScore {
  teamId: string
  week: number
  points: number
}

export interface OddsInput {
  teams: readonly { teamId: string; divisionId?: string }[]
  /** Records after `week`. */
  records: readonly { teamId: string; wins: number; losses: number; ties: number }[]
  /** Every regular-season team score through `week`. */
  weeklyScores: readonly OddsWeeklyScore[]
  /** Every regular-season pairing, played or not. */
  schedule: readonly OddsGame[]
  /** The last completed week. */
  week: number
  regularSeasonEndWeek: number
  rules: LeagueRules
  iterations?: number
  seed?: number
}

export interface TeamOdds {
  playoff: number
  bye: number
  relegated: number
  promoted: number
}

export interface OddsResult {
  now: Map<string, TeamOdds>
  /** The same model as of the week before. Undefined in week one. */
  before?: Map<string, TeamOdds>
}

const DEFAULT_ITERATIONS = 5000
/** Weeks of league-average scoring blended into each team's mean, so a
 *  team's three-week hot start does not read as its true level. */
const SHRINK_WEEKS = 3

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function normal(rand: () => number): number {
  // Box-Muller. 1 - rand() keeps log() away from zero.
  const u = 1 - rand()
  const v = rand()
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

interface Table {
  records: Map<string, { wins: number; losses: number; ties: number }>
  pointsFor: Map<string, number>
  remaining: OddsGame[]
  mean: Map<string, number>
  sd: number
}

/** The table, strengths and schedule as they stood after `throughWeek`. */
function tableAfter(input: OddsInput, throughWeek: number): Table {
  const scores = input.weeklyScores.filter((s) => s.week <= throughWeek)

  // Records: start from the reported ones and take back any week after
  // `throughWeek`, game by game.
  const records = new Map(
    input.records.map((r) => [r.teamId, { wins: r.wins, losses: r.losses, ties: r.ties }]),
  )
  const scoreOf = new Map(input.weeklyScores.map((s) => [`${s.week}:${s.teamId}`, s.points]))
  for (const g of input.schedule) {
    if (g.week <= throughWeek || g.week > input.week) continue
    const h = scoreOf.get(`${g.week}:${g.homeTeamId}`)
    const a = scoreOf.get(`${g.week}:${g.awayTeamId}`)
    if (h == null || a == null) continue
    const hr = records.get(g.homeTeamId)
    const ar = records.get(g.awayTeamId)
    if (!hr || !ar) continue
    if (h > a) { hr.wins--; ar.losses-- } else if (a > h) { ar.wins--; hr.losses-- } else { hr.ties--; ar.ties-- }
  }

  const pointsFor = new Map<string, number>()
  const byTeam = new Map<string, number[]>()
  for (const s of scores) {
    pointsFor.set(s.teamId, (pointsFor.get(s.teamId) ?? 0) + s.points)
    const list = byTeam.get(s.teamId) ?? []
    list.push(s.points)
    byTeam.set(s.teamId, list)
  }

  const all = scores.map((s) => s.points)
  const leagueMean = all.length ? all.reduce((a, b) => a + b, 0) / all.length : 100
  const mean = new Map<string, number>()
  let sq = 0
  let n = 0
  for (const t of input.teams) {
    const list = byTeam.get(t.teamId) ?? []
    const raw = list.length ? list.reduce((a, b) => a + b, 0) / list.length : leagueMean
    mean.set(t.teamId, (raw * list.length + leagueMean * SHRINK_WEEKS) / (list.length + SHRINK_WEEKS))
    for (const p of list) { sq += (p - raw) ** 2; n++ }
  }
  // Pooled within-team spread. Falls back to a typical fantasy-football
  // week when there is not enough season to measure one.
  const sd = n > input.teams.length ? Math.sqrt(sq / (n - input.teams.length)) : 25

  const remaining = input.schedule.filter(
    (g) => g.week > throughWeek && g.week <= input.regularSeasonEndWeek,
  )
  return { records, pointsFor, remaining, mean, sd }
}

function simulate(input: OddsInput, table: Table, iterations: number, seed: number) {
  const rand = mulberry32(seed)
  const ids = input.teams.map((t) => t.teamId)
  const division = new Map(input.teams.map((t) => [t.teamId, t.divisionId]))
  const tally = new Map<string, TeamOdds>(
    ids.map((id) => [id, { playoff: 0, bye: 0, relegated: 0, promoted: 0 }]),
  )
  // Remaining games are a fixed list; scores per team per week are
  // drawn once and reused, so a team's points-for stays consistent.
  const weeks = [...new Set(table.remaining.map((g) => g.week))]

  for (let i = 0; i < iterations; i++) {
    const w = new Map<string, number>()
    const l = new Map<string, number>()
    const t = new Map<string, number>()
    const pf = new Map<string, number>()
    for (const week of weeks) {
      const drawn = new Map<string, number>()
      const draw = (id: string) => {
        let v = drawn.get(id)
        if (v == null) {
          v = (table.mean.get(id) ?? 100) + table.sd * normal(rand)
          drawn.set(id, v)
          pf.set(id, (pf.get(id) ?? 0) + v)
        }
        return v
      }
      for (const g of table.remaining) {
        if (g.week !== week) continue
        const h = draw(g.homeTeamId)
        const a = draw(g.awayTeamId)
        if (h > a) {
          w.set(g.homeTeamId, (w.get(g.homeTeamId) ?? 0) + 1)
          l.set(g.awayTeamId, (l.get(g.awayTeamId) ?? 0) + 1)
        } else if (a > h) {
          w.set(g.awayTeamId, (w.get(g.awayTeamId) ?? 0) + 1)
          l.set(g.homeTeamId, (l.get(g.homeTeamId) ?? 0) + 1)
        } else {
          t.set(g.homeTeamId, (t.get(g.homeTeamId) ?? 0) + 1)
          t.set(g.awayTeamId, (t.get(g.awayTeamId) ?? 0) + 1)
        }
      }
    }
    const final: RuleTeam[] = ids.map((id) => {
      const r = table.records.get(id) ?? { wins: 0, losses: 0, ties: 0 }
      return {
        teamId: id,
        divisionId: division.get(id),
        wins: r.wins + (w.get(id) ?? 0),
        losses: r.losses + (l.get(id) ?? 0),
        ties: r.ties + (t.get(id) ?? 0),
        pointsFor: (table.pointsFor.get(id) ?? 0) + (pf.get(id) ?? 0),
      }
    })
    for (const [id, o] of seasonOutcomes(final, input.rules)) {
      const c = tally.get(id)!
      if (o.playoff) c.playoff++
      if (o.bye) c.bye++
      if (o.relegated) c.relegated++
      if (o.promoted) c.promoted++
    }
  }
  for (const c of tally.values()) {
    c.playoff /= iterations
    c.bye /= iterations
    c.relegated /= iterations
    c.promoted /= iterations
  }
  return tally
}

export function computePlayoffOdds(input: OddsInput): OddsResult {
  const iterations = input.iterations ?? DEFAULT_ITERATIONS
  const seed = input.seed ?? 20260101 + input.week
  const now = simulate(input, tableAfter(input, input.week), iterations, seed)
  const before =
    input.week > 1
      ? simulate(input, tableAfter(input, input.week - 1), iterations, seed)
      : undefined
  return { now, before }
}

/** "78%", with the ends honest: a simulation can say "almost always",
 *  not "clinched". */
export function formatOdds(p: number): string {
  if (p >= 1) return '>99%'
  if (p <= 0) return '<1%'
  const n = Math.round(p * 100)
  if (n >= 100) return '>99%'
  if (n <= 0) return '<1%'
  return `${n}%`
}
