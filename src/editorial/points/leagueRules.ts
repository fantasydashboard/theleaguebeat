/**
 * How a league decides its season: who makes the playoffs, who gets a
 * bye, who goes down and who comes up.
 *
 * Platforms expose almost none of this. Sleeper knows "6 playoff teams"
 * and nothing about "the top three in EACH division", byes per
 * division, or a two-tier league where the bottom of one feeds the top
 * of another. So the rules are set per league by an admin (see the
 * `league_rules` table) and fall back to the platform's flat cutoff.
 *
 * Pure: no I/O, no clock, no randomness.
 */

/** A number of places, counted per division or across the league. */
export interface RuleSlot {
  perDivision?: number
  overall?: number
}

export interface LeagueRules {
  /** Who makes the playoffs, from the top. */
  playoffs?: RuleSlot
  /** Who skips the first round, from the top. A subset of playoffs. */
  byes?: RuleSlot
  /** Who goes down, from the bottom. `to` names the league below. */
  relegation?: RuleSlot & { to?: string }
  /** Who goes up on regular-season finish, from the top. */
  promotion?: RuleSlot & { to?: string }
}

/** One team's place in the table, as a season's tiebreaks rank it. */
export interface RuleTeam {
  teamId: string
  divisionId?: string
  wins: number
  losses: number
  ties: number
  pointsFor: number
}

export interface Outcome {
  playoff: boolean
  bye: boolean
  relegated: boolean
  promoted: boolean
}

export type Zone = 'bye' | 'playoff' | 'promotion' | 'relegation' | 'out'

/**
 * The rules to run a league on: the admin's when set, otherwise the
 * platform's playoff count. Undefined when neither says anything.
 */
export function effectiveRules(
  rules: LeagueRules | null | undefined,
  playoffCutoff: number | undefined,
): LeagueRules | undefined {
  if (rules && Object.keys(rules).length > 0) return rules
  if (playoffCutoff && playoffCutoff > 0) return { playoffs: { overall: playoffCutoff } }
  return undefined
}

/** True when the rules count anything per division AND the league has
 *  divisions to count in. A per-division rule on a league without
 *  divisions is treated as overall, rather than crashing or silently
 *  sending nobody anywhere. */
export function isDivisional(rules: LeagueRules | undefined, teams: readonly RuleTeam[]): boolean {
  if (!rules) return false
  const anyPerDivision = [rules.playoffs, rules.byes, rules.relegation, rules.promotion].some(
    (s) => (s?.perDivision ?? 0) > 0,
  )
  return anyPerDivision && new Set(teams.map((t) => t.divisionId).filter(Boolean)).size > 1
}

const pct = (t: RuleTeam) => {
  const g = t.wins + t.losses + t.ties
  return g > 0 ? (t.wins + 0.5 * t.ties) / g : 0
}

/** Record first, points for second: Sleeper's default tiebreak. */
export function compareTeams(a: RuleTeam, b: RuleTeam): number {
  return pct(b) - pct(a) || b.wins - a.wins || b.pointsFor - a.pointsFor
}

/** Teams in finishing order: one list overall, and one per division. */
export function rankTeams(teams: readonly RuleTeam[]): {
  overall: RuleTeam[]
  byDivision: Map<string, RuleTeam[]>
} {
  const overall = [...teams].sort(compareTeams)
  const byDivision = new Map<string, RuleTeam[]>()
  for (const t of overall) {
    const key = t.divisionId ?? ''
    const list = byDivision.get(key) ?? []
    list.push(t)
    byDivision.set(key, list)
  }
  return { overall, byDivision }
}

/** The teams a slot takes, from the top (or the bottom when `fromBottom`). */
function take(
  slot: RuleSlot | undefined,
  ranked: { overall: RuleTeam[]; byDivision: Map<string, RuleTeam[]> },
  divisional: boolean,
  fromBottom: boolean,
): Set<string> {
  const out = new Set<string>()
  if (!slot) return out
  const pick = (list: RuleTeam[], n: number) => {
    const ordered = fromBottom ? [...list].reverse() : list
    for (const t of ordered.slice(0, Math.max(0, n))) out.add(t.teamId)
  }
  if (divisional && slot.perDivision) {
    for (const list of ranked.byDivision.values()) pick(list, slot.perDivision)
  } else if (slot.perDivision && !slot.overall) {
    // Per-division rule, but no divisions: one division is the league.
    pick(ranked.overall, slot.perDivision)
  }
  if (slot.overall) pick(ranked.overall, slot.overall)
  return out
}

/** Where every team finishes under the rules, given final standings. */
export function seasonOutcomes(
  teams: readonly RuleTeam[],
  rules: LeagueRules | undefined,
): Map<string, Outcome> {
  const ranked = rankTeams(teams)
  const divisional = isDivisional(rules, teams)
  const playoff = take(rules?.playoffs, ranked, divisional, false)
  const bye = take(rules?.byes, ranked, divisional, false)
  const relegated = take(rules?.relegation, ranked, divisional, true)
  const promoted = take(rules?.promotion, ranked, divisional, false)
  const out = new Map<string, Outcome>()
  for (const t of teams) {
    out.set(t.teamId, {
      playoff: playoff.has(t.teamId),
      bye: bye.has(t.teamId),
      relegated: relegated.has(t.teamId),
      promoted: promoted.has(t.teamId),
    })
  }
  return out
}

/** The single label a team's current place earns, most important first. */
export function zoneOf(o: Outcome): Zone {
  if (o.relegated) return 'relegation'
  if (o.promoted) return 'promotion'
  if (o.bye) return 'bye'
  if (o.playoff) return 'playoff'
  return 'out'
}

const word = (n: number) =>
  ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'][n] ?? String(n)

function slotPhrase(slot: RuleSlot, divisional: boolean, end: 'top' | 'bottom'): string {
  const parts: string[] = []
  if (slot.perDivision) {
    const n = slot.perDivision
    const where = divisional ? ' in each division' : ''
    parts.push(
      n === 1
        ? `the ${end === 'top' ? 'top' : 'last-place'} team${where}`
        : `the ${end} ${word(n)}${where}`,
    )
  }
  if (slot.overall) {
    const n = slot.overall
    parts.push(
      n === 1
        ? `the ${end === 'top' ? 'top' : 'last-place'} team overall`
        : `the ${end} ${word(n)}${slot.perDivision ? ' overall' : ''}`,
    )
  }
  return parts.join(' and ')
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * The rules in a sentence or three, for the reader:
 * "The top three in each division make the playoffs. The top team in
 * each division gets a bye. The last-place team in each division goes
 * down to Futures Football League."
 */
export function describeRules(rules: LeagueRules | undefined, divisional: boolean): string {
  if (!rules) return ''
  const lines: string[] = []
  if (rules.playoffs) {
    const n = rules.playoffs.perDivision ?? rules.playoffs.overall ?? 0
    lines.push(`${cap(slotPhrase(rules.playoffs, divisional, 'top'))} make${n === 1 ? 's' : ''} the playoffs.`)
  }
  if (rules.byes) {
    const n = rules.byes.perDivision ?? rules.byes.overall ?? 0
    lines.push(`${cap(slotPhrase(rules.byes, divisional, 'top'))} get${n === 1 ? 's' : ''} a first-round bye.`)
  }
  if (rules.promotion) {
    const n = rules.promotion.perDivision ?? rules.promotion.overall ?? 0
    const to = rules.promotion.to ? ` to ${rules.promotion.to}` : ''
    lines.push(
      `${cap(slotPhrase(rules.promotion, divisional, 'top'))} in the regular season ${n === 1 ? 'is' : 'are'} promoted${to}.`,
    )
  }
  if (rules.relegation) {
    const n = rules.relegation.perDivision ?? rules.relegation.overall ?? 0
    const to = rules.relegation.to ? ` to ${rules.relegation.to}` : ''
    lines.push(`${cap(slotPhrase(rules.relegation, divisional, 'bottom'))} ${n === 1 ? 'is' : 'are'} relegated${to}.`)
  }
  return lines.join(' ')
}
