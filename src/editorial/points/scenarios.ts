/**
 * The final week, every way it can go: what a team needs to clinch.
 *
 * computeClinch proves what is settled and finds simple paths, but it
 * counts every tie on record against the team, because points cannot
 * be known in advance. In the last week that throws away the story:
 * "lose, and stay ahead of Gridiron Man in total points" is a real way
 * in, and often the only one. So here the points tiebreak is a
 * condition the reader can watch, not a coin that always lands wrong.
 *
 * Only the card team's own ties are conditions. A place depends only on
 * how many teams finish above it (see inSlot), never on how the others
 * order among themselves, so ties between two other teams stay worst
 * case and nothing listed here is ever a hope.
 *
 * Every combination listed guarantees the goal in every outcome it
 * covers. Only the shortest are kept: a combination that contains a
 * listed one says nothing new.
 *
 * Pure: no I/O, no clock, no randomness.
 */
import { inSlot, type Goal, type Standing } from './clinch'
import { isDivisional, type LeagueRules, type RuleSlot } from './leagueRules'

export type Condition =
  /** That team's game this week goes the other way. */
  | { kind: 'loses'; teamId: string }
  /** Finish ahead of that team on points. `lead` is the card team's
   *  points for minus theirs, now. */
  | { kind: 'ahead'; teamId: string; lead?: number }

/** `anyOf: []` means the own result alone guarantees it. */
export interface ScenarioBlock {
  own: 'win' | 'loss'
  anyOf: Condition[][]
}

export interface ScenarioInput {
  teams: readonly { teamId: string; divisionId?: string }[]
  records: readonly { teamId: string; wins: number; losses: number; ties: number }[]
  /** The final week only. */
  games: readonly { homeTeamId: string; awayTeamId: string }[]
  rules: LeagueRules
  pointsFor?: ReadonlyMap<string, number>
}

/** Past three other results, a line stops being something to watch. */
const MAX_CONDITIONS = 3

function slotFor(rules: LeagueRules, goal: Goal): RuleSlot | undefined {
  return goal === 'playoff' ? rules.playoffs
    : goal === 'bye' ? rules.byes
      : goal === 'promotion' ? rules.promotion
        : rules.relegation
}

/** Internal literal: a game decided one way, or a points tie won. */
type Lit = { game: number; homeWins: boolean } | { ahead: number }

/**
 * The ways `teamId` gets `goal` this week, by its own result. Null when
 * the goal is already decided, or when no combination of up to three
 * other results guarantees it.
 */
export function finalWeekScenarios(input: ScenarioInput, teamId: string, goal: Goal): ScenarioBlock[] | null {
  const slot = slotFor(input.rules, goal)
  if (!slot) return null
  const fromBottom = goal === 'safety'
  const ids = input.teams.map((t) => t.teamId)
  const i = ids.indexOf(teamId)
  if (i < 0) return null
  const idx = new Map(ids.map((id, k) => [id, k]))
  const divisional = isDivisional(
    input.rules,
    input.teams.map((t) => ({ ...t, wins: 0, losses: 0, ties: 0, pointsFor: 0 })),
  )
  const sameDivisionOnly = divisional && !!slot.perDivision && !slot.overall

  const base: Standing[] = ids.map((id, k) => {
    const r = input.records.find((x) => x.teamId === id)
    return { w: r?.wins ?? 0, l: r?.losses ?? 0, t: r?.ties ?? 0, div: input.teams[k].divisionId ?? '' }
  })
  const games = input.games
    .map((g) => ({ h: idx.get(g.homeTeamId) ?? -1, a: idx.get(g.awayTeamId) ?? -1 }))
    .filter((g) => g.h >= 0 && g.a >= 0)
  const ownGame = games.findIndex((g) => g.h === i || g.a === i)
  if (ownGame < 0) return null
  const others = games.map((_, k) => k).filter((k) => k !== ownGame)

  const pfOf = (k: number) => input.pointsFor?.get(ids[k])
  const leadOver = (j: number): number | undefined => {
    const mine = pfOf(i)
    const theirs = pfOf(j)
    return mine == null || theirs == null ? undefined : Math.round((mine - theirs) * 100) / 100
  }

  /** The table after this week: the own result, the decided games, and
   *  one outcome per free game (0: away wins, 1: home wins, 2: a tie). */
  const tableAfter = (ownWin: boolean, decided: Map<number, boolean>, outcomes: number[], free: number[]) => {
    const t = base.map((r) => ({ ...r }))
    const play = (g: number, o: number) => {
      const { h, a } = games[g]
      if (o === 2) { t[h].t++; t[a].t++ } else if (o === 1) { t[h].w++; t[a].l++ } else { t[a].w++; t[h].l++ }
    }
    const og = games[ownGame]
    play(ownGame, (og.h === i ? ownWin : !ownWin) ? 1 : 0)
    for (const [g, homeWins] of decided) play(g, homeWins ? 1 : 0)
    free.forEach((g, k) => play(g, outcomes[k]))
    return t
  }

  /** Every outcome of the free games: `sides[k]` is 2 (win or loss) or
   *  3 (a tie too). */
  const eachOutcome = function* (sides: number[]): Generator<number[]> {
    const o = sides.map(() => 0)
    for (;;) {
      yield o
      let k = 0
      while (k < o.length && ++o[k] === sides[k]) { o[k] = 0; k++ }
      if (k === o.length) return
    }
  }

  /** Does every outcome the combination covers give the team the goal? */
  const guarantees = (ownWin: boolean, combo: Lit[]): boolean => {
    const decided = new Map<number, boolean>()
    const ahead = new Set<number>()
    for (const l of combo) {
      if ('ahead' in l) ahead.add(l.ahead)
      else decided.set(l.game, l.homeWins)
    }
    const free = others.filter((g) => !decided.has(g))
    // A tied game can lift a team the card counts on passing from level
    // on record to above it, so games with those teams in them are also
    // played out as ties. Anyone else's tie lands between their win and
    // their loss, both already covered.
    const sides = free.map((g) => (ahead.has(games[g].h) || ahead.has(games[g].a) ? 3 : 2))
    for (const outcome of eachOutcome(sides)) {
      const t = tableAfter(ownWin, decided, outcome, free)
      const held = inSlot(t, i, slot, fromBottom, divisional, (j) => ahead.has(j))
      if (fromBottom ? held : !held) return false
    }
    return true
  }

  /** Teams the card team can finish level with on record. */
  const canTie = (ownWin: boolean): number[] => {
    const out = new Set<number>()
    for (const outcome of eachOutcome(others.map(() => 2))) {
      const t = tableAfter(ownWin, new Map(), outcome, others)
      const pct = (r: Standing) => { const g = r.w + r.l + r.t; return g ? (r.w + 0.5 * r.t) / g : 0 }
      for (let j = 0; j < t.length; j++) {
        if (j === i || (sameDivisionOnly && t[j].div !== t[i].div)) continue
        if (pct(t[j]) === pct(t[i]) && t[j].w === t[i].w) out.add(j)
      }
    }
    return [...out].sort((a, b) => a - b)
  }

  const blocks: ScenarioBlock[] = []
  let decidedBoth = true
  for (const ownWin of [true, false]) {
    const lits: Lit[] = [
      ...others.flatMap((g) => [{ game: g, homeWins: false }, { game: g, homeWins: true }]),
      ...canTie(ownWin).map((j) => ({ ahead: j })),
    ]
    const found: Lit[][] = []
    const contains = (big: Lit[], small: Lit[]) => small.every((l) => big.includes(l))
    const search = (start: number, combo: Lit[], size: number) => {
      if (combo.length === size) {
        if (found.some((f) => contains(combo, f))) return
        if (guarantees(ownWin, combo)) found.push([...combo])
        return
      }
      for (let k = start; k < lits.length; k++) {
        const l = lits[k]
        // One literal per game.
        if (!('ahead' in l) && combo.some((c) => !('ahead' in c) && c.game === l.game)) continue
        combo.push(l)
        search(k + 1, combo, size)
        combo.pop()
      }
    }
    for (let size = 0; size <= MAX_CONDITIONS; size++) {
      search(0, [], size)
      if (found.length && found[0].length === 0) break
    }
    if (!(found.length && found[0].length === 0)) decidedBoth = false
    if (!found.length) continue

    const asCondition = (l: Lit): Condition => {
      if ('ahead' in l) {
        const lead = leadOver(l.ahead)
        return lead == null ? { kind: 'ahead', teamId: ids[l.ahead] } : { kind: 'ahead', teamId: ids[l.ahead], lead }
      }
      const g = games[l.game]
      return { kind: 'loses', teamId: ids[l.homeWins ? g.a : g.h] }
    }
    const aheads = (c: Lit[]) => c.filter((l) => 'ahead' in l).length
    found.sort((a, b) => a.length - b.length || aheads(a) - aheads(b))
    blocks.push({
      own: ownWin ? 'win' : 'loss',
      anyOf: found.length === 1 && found[0].length === 0 ? [] : found.map((c) => c.map(asCondition)),
    })
  }
  // Clinched whatever happens: nothing to watch.
  if (decidedBoth) return null
  return blocks.length ? blocks : null
}
