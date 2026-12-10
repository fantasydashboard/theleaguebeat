/**
 * What is decided, and what it takes to decide the rest.
 *
 * The odds (playoffOdds) can only say ">99%": a simulation samples the
 * future, it does not prove anything about it. This proves. Every
 * win/loss combination of the remaining regular-season games is played
 * out (two weeks of a ten- or twelve-team league is 1,024 or 4,096 of
 * them), and a team has clinched something only if it gets it in all of
 * them.
 *
 * TIES ON RECORD GO AGAINST THE TEAM. The leagues break a tied record on
 * points scored, which cannot be known in advance. So "clinched" means
 * clinched even if every tie on record breaks the wrong way, and
 * "eliminated" means out even if every tie breaks the right way. That is
 * stricter than a commissioner would be, and never wrong.
 *
 * Pure: no I/O, no clock, no randomness.
 */
import { isDivisional, type LeagueRules, type RuleSlot } from './leagueRules'

export type Goal = 'playoff' | 'bye' | 'promotion' | 'safety'

export interface Lock {
  /** Gets it in every remaining outcome, whatever the tiebreak. */
  clinched: boolean
  /** Gets it in no remaining outcome, whatever the tiebreak. For
   *  `safety`, eliminated means relegated. */
  eliminated: boolean
}

/** One way to clinch: at least `wins` more wins of its own, and (when
 *  `other` is set) the other team winning at most `otherMaxWins`. */
export interface Path {
  wins: number
  other?: { teamId: string; maxWins: number; games: number }
}

export interface ClinchResult {
  locks: Map<string, Partial<Record<Goal, Lock>>>
  /** Ways to clinch, for goals still open. Empty when no simple path
   *  (own wins plus one other team's results) guarantees it. */
  paths: Map<string, Partial<Record<Goal, Path[]>>>
  /** Games each team has left. */
  gamesLeft: Map<string, number>
}

export interface ClinchInput {
  teams: readonly { teamId: string; divisionId?: string }[]
  records: readonly { teamId: string; wins: number; losses: number; ties: number }[]
  schedule: readonly { week: number; homeTeamId: string; awayTeamId: string }[]
  week: number
  regularSeasonEndWeek: number
  rules: LeagueRules
}

/** 2^15: three weeks of a ten-team league. Past that the enumeration is
 *  too slow for a page, and nothing is reported rather than a guess. */
const MAX_GAMES = 15

/** A team's final line, and the division it is ranked in. */
export interface Standing { w: number; l: number; t: number; div: string }
const pctOf = (r: Standing) => {
  const g = r.w + r.l + r.t
  return g > 0 ? (r.w + 0.5 * r.t) / g : 0
}
/** Same order as compareTeams, minus the points tiebreak: >0 when a ranks above b. */
const cmp = (a: Standing, b: Standing) => pctOf(a) - pctOf(b) || a.w - b.w

/**
 * Whether team i ends in the slot. For a bottom slot (relegation), "in
 * the slot" means relegated.
 *
 * `winsTie(j)`: i finishes ahead of j when the two are level on record,
 * which in these leagues means more points. A team's place depends only
 * on how many teams finish above it (or below, for a bottom slot), so
 * how the others order among themselves never matters.
 */
export function inSlot(
  table: readonly Standing[],
  i: number,
  slot: RuleSlot,
  fromBottom: boolean,
  divisional: boolean,
  winsTie: (j: number) => boolean,
): boolean {
  // From the top: the teams that finish above i. From the bottom: the
  // teams that finish below it.
  const past = (sameDivisionOnly: boolean) => {
    let n = 0
    for (let j = 0; j < table.length; j++) {
      if (j === i || (sameDivisionOnly && table[j].div !== table[i].div)) continue
      const c = fromBottom ? cmp(table[i], table[j]) : cmp(table[j], table[i])
      if (c > 0) n++
      else if (c === 0 && (fromBottom ? winsTie(j) : !winsTie(j))) n++
    }
    return n
  }
  let held = false
  const test = (k: number | undefined, perDivision: boolean) => {
    if (k && past(perDivision) < k) held = true
  }
  if (divisional && slot.perDivision) test(slot.perDivision, true)
  else if (slot.perDivision && !slot.overall) test(slot.perDivision, false)
  if (slot.overall) test(slot.overall, false)
  return held
}

export function computeClinch(input: ClinchInput): ClinchResult | null {
  const games = input.schedule.filter(
    (g) => g.week > input.week && g.week <= input.regularSeasonEndWeek,
  )
  if (games.length === 0 || games.length > MAX_GAMES) return null

  const ids = input.teams.map((t) => t.teamId)
  const idx = new Map(ids.map((id, i) => [id, i]))
  const n = ids.length
  const divisional = isDivisional(input.rules, input.teams.map((t) => ({ ...t, wins: 0, losses: 0, ties: 0, pointsFor: 0 })))
  const div = input.teams.map((t) => t.divisionId ?? '')

  const base: Standing[] = ids.map((id, i) => {
    const r = input.records.find((x) => x.teamId === id)
    return { w: r?.wins ?? 0, l: r?.losses ?? 0, t: r?.ties ?? 0, div: div[i] }
  })
  const gamesLeft = new Map(ids.map((id) => [id, 0]))
  const home = games.map((g) => idx.get(g.homeTeamId) ?? -1)
  const away = games.map((g) => idx.get(g.awayTeamId) ?? -1)
  for (const g of games) {
    gamesLeft.set(g.homeTeamId, (gamesLeft.get(g.homeTeamId) ?? 0) + 1)
    gamesLeft.set(g.awayTeamId, (gamesLeft.get(g.awayTeamId) ?? 0) + 1)
  }

  const goals: { goal: Goal; slot: RuleSlot; fromBottom: boolean }[] = []
  if (input.rules.playoffs) goals.push({ goal: 'playoff', slot: input.rules.playoffs, fromBottom: false })
  if (input.rules.byes) goals.push({ goal: 'bye', slot: input.rules.byes, fromBottom: false })
  if (input.rules.promotion) goals.push({ goal: 'promotion', slot: input.rules.promotion, fromBottom: false })
  if (input.rules.relegation) goals.push({ goal: 'safety', slot: input.rules.relegation, fromBottom: true })

  /**
   * Whether team i holds a slot, under worst-case (it loses every tie)
   * and best-case (it wins every tie) tiebreaks. A team's place depends
   * only on how many teams finish above it (or below, for a bottom
   * slot), so the others' order among themselves never matters.
   */
  /**
   * Whether team i holds a slot under worst-case (it loses every tie)
   * and best-case (it wins every tie) tiebreaks.
   * For a top slot: guaranteed = held even losing ties, possible = held
   * winning them. For the drop: guaranteed = relegated even winning
   * ties, possible = relegated when losing them.
   */
  const holds = (recs: Standing[], i: number, slot: RuleSlot, fromBottom: boolean) => {
    const winning = inSlot(recs, i, slot, fromBottom, divisional, () => true)
    const losing = inSlot(recs, i, slot, fromBottom, divisional, () => false)
    return fromBottom
      ? { guaranteed: winning, possible: losing }
      : { guaranteed: losing, possible: winning }
  }

  const combos = 1 << games.length
  // Per combo: wins each team adds, and per goal per team whether the
  // goal is guaranteed (top slots) or avoided for sure (safety).
  const addedWins: Uint8Array[] = []
  const sure = goals.map(() => [] as Uint8Array[])
  const maybe = goals.map(() => new Uint8Array(n))

  const recs: Standing[] = base.map((r) => ({ ...r }))
  for (let mask = 0; mask < combos; mask++) {
    for (let i = 0; i < n; i++) { recs[i].w = base[i].w; recs[i].l = base[i].l; recs[i].t = base[i].t }
    const added = new Uint8Array(n)
    for (let g = 0; g < games.length; g++) {
      const h = home[g]
      const a = away[g]
      if (h < 0 || a < 0) continue
      if (mask & (1 << g)) { recs[h].w++; recs[a].l++; added[h]++ }
      else { recs[a].w++; recs[h].l++; added[a]++ }
    }
    addedWins.push(added)
    goals.forEach((gl, gi) => {
      const row = new Uint8Array(n)
      for (let i = 0; i < n; i++) {
        const h = holds(recs, i, gl.slot, gl.fromBottom)
        if (gl.goal === 'safety') {
          // Safe = not relegated even in the worst case.
          row[i] = h.possible ? 0 : 1
          if (!h.guaranteed) maybe[gi][i] = 1 // could stay up
        } else {
          row[i] = h.guaranteed ? 1 : 0
          if (h.possible) maybe[gi][i] = 1
        }
      }
      sure[gi].push(row)
    })
  }

  const locks = new Map<string, Partial<Record<Goal, Lock>>>()
  const paths = new Map<string, Partial<Record<Goal, Path[]>>>()
  for (let i = 0; i < n; i++) {
    const id = ids[i]
    const lock: Partial<Record<Goal, Lock>> = {}
    const ways: Partial<Record<Goal, Path[]>> = {}
    goals.forEach((gl, gi) => {
      let all = true
      for (let c = 0; c < combos; c++) if (!sure[gi][c][i]) { all = false; break }
      const eliminated = !maybe[gi][i]
      lock[gl.goal] = { clinched: all, eliminated }
      if (!all && !eliminated) ways[gl.goal] = findPaths(i, gi)
    })
    locks.set(id, lock)
    paths.set(id, ways)
  }

  /**
   * The simplest guarantees for team i: its own wins alone, then its
   * own wins plus one other team falling short. Smallest asks first; a
   * path that is implied by a smaller one is not repeated.
   */
  function findPaths(i: number, gi: number): Path[] {
    const own = gamesLeft.get(ids[i]) ?? 0
    const guaranteedWhen = (pred: (added: Uint8Array) => boolean) => {
      let any = false
      for (let c = 0; c < combos; c++) {
        if (!pred(addedWins[c])) continue
        any = true
        if (!sure[gi][c][i]) return false
      }
      return any
    }
    const out: Path[] = []
    let alone = Infinity
    for (let w = 0; w <= own; w++) {
      if (guaranteedWhen((a) => a[i] >= w)) { alone = w; out.push({ wins: w }); break }
    }
    for (let w = 0; w < Math.min(alone, own + 1); w++) {
      for (let j = 0; j < n; j++) {
        if (j === i) continue
        const theirs = gamesLeft.get(ids[j]) ?? 0
        // Most lenient first: the fewest losses asked of the other team.
        for (let m = theirs - 1; m >= 0; m--) {
          const pred = (a: Uint8Array) => a[i] >= w && a[j] <= m
          if (guaranteedWhen(pred)) {
            // "c clinches if d doesn't win" when c plays d is just "c
            // wins" in disguise. Keep a path only if it covers some
            // outcome the own-wins path does not.
            let adds = false
            for (let c = 0; c < combos; c++) {
              if (pred(addedWins[c]) && addedWins[c][i] < alone) { adds = true; break }
            }
            if (!adds) break
            // Skip if a path with fewer own wins already uses this team
            // with an equal or easier ask.
            const dominated = out.some(
              (p) => p.other?.teamId === ids[j] && p.wins <= w && p.other.maxWins >= m,
            )
            if (!dominated) out.push({ wins: w, other: { teamId: ids[j], maxWins: m, games: theirs } })
            break
          }
        }
      }
    }
    return out.sort((a, b) => a.wins - b.wins || (a.other ? 1 : 0) - (b.other ? 1 : 0))
  }

  return { locks, paths, gamesLeft }
}
