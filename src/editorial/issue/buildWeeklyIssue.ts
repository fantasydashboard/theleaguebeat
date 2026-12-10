/**
 * The weekly issue — every issue after the first.
 *
 * The preseason issue runs on projections because nothing else exists.
 * From week one it runs on RESULTS, and the change of evidence is the
 * point: a projection-based ranking in week six is a stale forecast
 * wearing a power ranking's clothes.
 *
 * SECTIONS GATE THEMSELVES. There is no phase table deciding that week
 * four shows X. Each builder below returns null when it has not earned
 * its place, and priority picks the lead from whatever survived. The
 * luck read knows it needs three weeks; the playoff picture knows it
 * needs a race to be close. Putting those preconditions in a calendar
 * would separate each rule from the thing it is a rule about.
 *
 * WEEK ONE IS THE TRAP. One result is not a power ranking, and week one
 * is when people look hardest. So the lead is what HAPPENED — the
 * biggest score, the closest game — and the ranking appears with its
 * evidence named rather than dressed up as a verdict.
 */
import { ordinal } from '../points/draftValue'
import { tierFor } from '../points/rosterStrength'
import type { PointsPowerRow } from '../points/powerScore'
import { describeLuck, readLuck, MIN_WEEKS_FOR_LUCK } from '../points/luck'
import { buildWireFacts, latestWireRun, describeCost, describeContest, type WireFacts } from '../points/wireFacts'
import { detectUpsets } from '../points/upsets'
import { buildWeeklyRecordBook } from '../points/recordWatch'
import { seriesFor, describeSeries, type HeadToHead } from '../points/headToHead'
import type { CareerRecord } from '../points/recordBook'
import type { LeagueTransaction } from '../transactions/types'
import {
  describeRules,
  effectiveRules,
  isDivisional,
  rankTeams,
  seasonOutcomes,
  zoneOf,
  type LeagueRules,
  type RuleTeam,
} from '../points/leagueRules'
import { computePlayoffOdds, formatOdds, type OddsResult } from '../points/playoffOdds'
import { computeClinch, type ClinchResult, type Goal, type Path } from '../points/clinch'
import { finalWeekScenarios, type Condition } from '../points/scenarios'
import type { Issue, IssueCard, IssueRow, IssueSection, IssueResult, ScenarioCard, ScenarioPart } from './types'
import { orderSections, formatResultScore, formatResultMargin } from './types'

export interface WeeklyIssueTeam {
  name: string
  avatarUrl?: string
  avatarColor?: string
  ownerInitials?: string
}

export interface WeeklyIssueInput {
  leagueName: string
  season: number
  /** The week just completed. */
  week: number
  /** Regular-season length, for the playoff picture. */
  regularSeasonEndWeek?: number
  /** How many teams make the playoffs. Without it there is no race to
   *  describe, so the playoff section is simply omitted. */
  playoffCutoff?: number
  /** How the league decides its season, as an admin set it. Falls back
   *  to `playoffCutoff` when absent. See leagueRules. */
  rules?: LeagueRules | null
  divisions?: readonly { id: string; name: string }[]
  /** Each team's division id, when the league has divisions. */
  teamDivision?: (teamId: string) => string | undefined
  /** Every regular-season pairing, played and to play. */
  schedule?: readonly { week: number; homeTeamId: string; awayTeamId: string }[]
  /** Every completed regular-season team score. */
  weeklyScores?: readonly { teamId: string; week: number; points: number }[]
  /** The reader's own team, when known: its card goes first. */
  viewerTeamId?: string
  /** All-play power, strongest first. */
  power: PointsPowerRow[]
  /** Actual records. */
  records?: { teamId: string; wins: number; losses: number; ties: number }[]
  /** The week's finished games. */
  results?: readonly IssueResult[]
  /** Everything that moved. */
  transactions?: readonly LeagueTransaction[]
  /** Power ranking as of last week, for movement. */
  previousPowerRank?: (teamId: string) => number | undefined
  /** The board to use when there is no previous week to rewind to —
   *  the projection board, for the first weekly issue of a season. */
  fallbackPriorRank?: (teamId: string) => number | undefined
  /** Every manager's record against every other, all-time. */
  headToHead?: HeadToHead
  /** teamId → the platform's stable owner id, which is what the
   *  head-to-head tally is keyed on. */
  ownerOf?: (teamId: string) => string | undefined
  /** Careers including the week just covered, and as they stood
   *  before it — the record book needs both tenses. */
  careers?: readonly CareerRecord[]
  careersBefore?: readonly CareerRecord[]
  /** Completed seasons behind this one. */
  seasonsPlayed?: number
  teamName: (teamId: string) => string
  team?: (teamId: string) => WeeklyIssueTeam | undefined
  playerImage?: (playerId: string) => string | null | undefined
}

const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * The board a team sat on going INTO the covered week.
 *
 * Last week's board when there is one; the projection board in the
 * first weekly issue of a season, where rewinding has nothing behind
 * it. Never the board the week produced — that would let a win
 * justify its own number.
 */
const priorRank = (input: WeeklyIssueInput, teamId: string): number | undefined =>
  input.previousPowerRank?.(teamId) ?? input.fallbackPriorRank?.(teamId)

/**
 * Section artwork.
 *
 * The weekly sections carried none, so the cover — which reads its
 * portrait off the lead section — rendered as text against an empty
 * half-screen, while the preseason issue had a crest. Every section
 * with a subject now names it.
 */
function artFor(input: WeeklyIssueInput, teamIds: string[]) {
  return {
    teamIds,
    logos: teamIds.map((teamId) => {
      const t = input.team?.(teamId)
      return { teamId, url: t?.avatarUrl, color: t?.avatarColor, initials: t?.ownerInitials }
    }),
  }
}

function visual(input: WeeklyIssueInput, teamId: string) {
  const t = input.team?.(teamId)
  if (!t) return {}
  return {
    teamId,
    logoUrl: t.avatarUrl,
    logoColor: t.avatarColor,
    logoInitials: t.ownerInitials,
  }
}

/* ─────────────────────────────────────────────────────────────────
   SECTIONS — each returns null when it has not earned its place.
───────────────────────────────────────────────────────────────── */

/**
 * What happened.
 *
 * LEADS WITH ITS BEST HOOK, not with the same one every week. "Who
 * scored most" is true every week by definition, so a section that
 * always opens on it opens on the least rare thing on the page — and
 * because this section also led every issue, all three leagues
 * published the same shape of cover on the same morning.
 *
 * So the headline is whichever of the week's angles is actually
 * unusual: a game decided by under a point, a team that scored near
 * the top and still lost, a hiding. The highest score is the floor,
 * not the default.
 */
function resultsSection(input: WeeklyIssueInput): IssueSection | null {
  const finals = (input.results ?? []).filter((m) => m.status === 'final')
  if (finals.length === 0) return null

  const scores = [...finals.flatMap((m) => [
    { teamId: m.homeTeamId, points: m.homeScore, won: m.homeScore >= m.awayScore },
    { teamId: m.awayTeamId, points: m.awayScore, won: m.awayScore > m.homeScore },
  ])].sort((a, b) => b.points - a.points)
  const top = scores[0]
  const byMargin = [...finals].sort(
    (a, b) => Math.abs(a.homeScore - a.awayScore) - Math.abs(b.homeScore - b.awayScore),
  )
  const closest = byMargin[0]
  const widest = byMargin[byMargin.length - 1]
  const closestMargin = round1(Math.abs(closest.homeScore - closest.awayScore))
  const widestMargin = round1(Math.abs(widest.homeScore - widest.awayScore))
  const nameOf = (m: IssueResult, wantWinner: boolean) => {
    const homeWon = m.homeScore >= m.awayScore
    return input.teamName(homeWon === wantWinner ? m.homeTeamId : m.awayTeamId)
  }

  // The unluckiest side of the week: scored near the top of the board
  // and lost anyway. Only counts in the top third — losing with the
  // sixth-best score is just losing.
  const unlucky = scores.find((s, i) => !s.won && i < Math.max(1, Math.floor(scores.length / 3)))

  let headline: string
  let support: string
  if (closestMargin < 1) {
    headline = `${nameOf(closest, true)} won it by ${closestMargin}.`
    support =
      `The closest game the league has had this season. ` +
      `${input.teamName(top.teamId)} put up the week's best on ${round1(top.points)}.`
  } else if (unlucky) {
    headline = `${input.teamName(unlucky.teamId)} scored ${round1(unlucky.points)} and lost.`
    support =
      `The ${ordinal(scores.indexOf(unlucky) + 1)}-best score in the league, and it bought nothing. ` +
      `${input.teamName(top.teamId)} led the week on ${round1(top.points)}.`
  } else if (widestMargin >= 60) {
    headline = `${nameOf(widest, true)} beat ${nameOf(widest, false)} by ${widestMargin}.`
    support =
      `The widest margin of the week. ` +
      `${input.teamName(top.teamId)} put up the best score on ${round1(top.points)}.`
  } else {
    headline = `${input.teamName(top.teamId)} put up ${round1(top.points)}.`
    support =
      `The week's highest score. ${nameOf(closest, true)} took the closest game by ${closestMargin}.`
  }

  // `lead` is the LEFT gutter — a rank, a slot, a grade. Putting a
  // stat label there printed "margin" down the left edge of every
  // list slide. The margin belongs in the sentence.
  const rows: IssueRow[] = finals.map((m) => {
    const homeWon = m.homeScore >= m.awayScore
    const winner = homeWon ? m.homeTeamId : m.awayTeamId
    const loser = homeWon ? m.awayTeamId : m.homeTeamId
    // Rank going INTO the week. Using the board this result produced
    // would let a win quietly justify its own number.
    const wr = priorRank(input, winner)
    const lr = priorRank(input, loser)
    const named =
      wr && lr
        ? `No. ${wr} ${input.teamName(winner)} beat No. ${lr} ${input.teamName(loser)}`
        : `${input.teamName(winner)} beat ${input.teamName(loser)}`
    // The rivalry, when there is one. A result is a fact; a result
    // with a series behind it is a story.
    const rivalry = describeSeries(
      seriesFor(input.headToHead, input.ownerOf?.(winner), input.ownerOf?.(loser)),
      input.teamName(winner),
    )
    const marginText = formatResultMargin(m)
    return {
      label: named,
      sub: rivalry ? `${marginText} · ${rivalry}` : marginText,
      value: formatResultScore(m),
      ...visual(input, winner),
    }
  })

  const subject =
    closestMargin < 1
      ? (closest.homeScore >= closest.awayScore ? closest.homeTeamId : closest.awayTeamId)
      : unlucky
        ? unlucky.teamId
        : widestMargin >= 60
          ? (widest.homeScore >= widest.awayScore ? widest.homeTeamId : widest.awayTeamId)
          : top.teamId
  return {
    id: 'results',
    eyebrow: 'The week',
    headline,
    support,
    visual: artFor(input, [subject]),
    rows,
    priority: 10,
  }
}

/**
 * The result the board said should not happen.
 *
 * Gated on pregame probability rather than rank distance — the top
 * two of a tight board are a coin flip, and No. 2 over No. 1 is not
 * a story. The ranks still write the sentence, because "No. 5 took
 * down No. 2" is how the sentence goes; the probability is printed
 * with it so the claim is checkable.
 */
function upsetSection(input: WeeklyIssueInput): IssueSection | null {
  if ((!input.previousPowerRank && !input.fallbackPriorRank) || input.power.length === 0) return null
  const upsets = detectUpsets({
    results: input.results,
    priorRank: (id) => priorRank(input, id),
    fieldSize: input.power.length,
  })
  if (upsets.length === 0) return null

  const lead = upsets[0]
  // NO ROWS. Every upset is already a row in the results section, with
  // the same ranks and the same score, one screen above — and the lead
  // one is the headline of this section as well. Three prints of one
  // result is not emphasis, it is the page losing its place. The
  // others get a clause instead.
  const alsoRan = upsets.slice(1)
  const others = alsoRan.length
    ? ` ${alsoRan
        .map((u) => `No. ${u.winnerRank} ${input.teamName(u.winnerId)} did it to No. ${u.loserRank} ${input.teamName(u.loserId)} too`)
        .join(', and ')}.`
    : ''

  return {
    id: 'upset',
    eyebrow: lead.heist ? 'The heist' : 'The upset',
    visual: artFor(input, [lead.winnerId, lead.loserId]),
    headline: `No. ${lead.winnerRank} took down No. ${lead.loserRank}.`,
    support:
      `${input.teamName(lead.winnerId)} beat ${input.teamName(lead.loserId)} ` +
      `by ${round1(lead.margin)}, from ${lead.gap} spots below them on the board. ` +
      `The board gets a rewrite this week.` + others,
    priority: 15,
  }
}

/**
 * The record book: what moved on Sunday, what is close next week.
 *
 * PRIORITY IS DYNAMIC. A record that actually changed hands is news
 * and sits above the rankings; a chase or a milestone is a preview
 * and sits below the trades. The same section earns a different slot
 * depending on whether it is reporting or forecasting, which is the
 * honest way to rank it against everything else on the page.
 */
function recordSection(input: WeeklyIssueInput): IssueSection | null {
  if (!input.careers || !input.careersBefore) return null
  const notes = buildWeeklyRecordBook({
    careers: input.careers,
    before: input.careersBefore,
    seasonsPlayed: input.seasonsPlayed ?? 0,
  })
  if (notes.length === 0) return null

  const lead = notes[0]
  const moved = lead.kind === 'moved'
  const rows: IssueRow[] = notes.map((n) => ({
    label: n.teamId ? input.teamName(n.teamId) : n.headline,
    value: n.headline,
    // `sub` is identity and renders as a small uppercase eyebrow. This
    // is a two-clause sentence, so it belongs in `note` — put in `sub`
    // it set "5 away, out of the 95 they average a week…" in 12px
    // capitals, the least readable thing on the page.
    note: n.detail,
    progress: n.progress
      ? {
          ...n.progress,
          against: n.against
            ? (() => {
                const t = n.against.teamId ? input.team?.(n.against.teamId) : undefined
                return {
                  name: n.against.name,
                  value: n.against.value,
                  logoUrl: t?.avatarUrl,
                  logoColor: t?.avatarColor,
                  logoInitials: t?.ownerInitials,
                }
              })()
            : undefined,
          neighbour: n.neighbour
            ? (() => {
                const t = n.neighbour.teamId ? input.team?.(n.neighbour.teamId) : undefined
                return {
                  name: n.neighbour.name,
                  gap: n.neighbour.gap,
                  leader: n.neighbour.leader,
                  logoUrl: t?.avatarUrl,
                  logoColor: t?.avatarColor,
                  logoInitials: t?.ownerInitials,
                }
              })()
            : undefined,
        }
      : undefined,
    ...(n.teamId ? visual(input, n.teamId) : {}),
  }))

  return {
    id: 'record-book',
    eyebrow: 'The record book',
    ...(lead.teamId ? { visual: artFor(input, [lead.teamId]) } : {}),
    headline: moved
      ? `${input.teamName(lead.teamId ?? '')} moved the all-time record.`
      : lead.detail.split('.')[0] + '.',
    support: moved
      ? 'The league has a new line in its history, and it happened on Sunday.'
      : 'Nothing here is a forecast about football. These are the numbers ' +
        'already on the board that are nearest to moving.',
    rows,
    priority: moved ? 18 : 35,
  }
}

/** Power rankings — the spine of every issue from week one. */
function powerSection(input: WeeklyIssueInput): IssueSection | null {
  if (input.power.length < 4) return null
  const field = input.power.length
  const weeksPlayed = input.power[0]?.weeksPlayed ?? 0
  const recordBy = new Map((input.records ?? []).map((r) => [r.teamId, r]))
  const luckBy = new Map(
    readLuck(
      input.power.map((p) => {
        const rec = recordBy.get(p.teamId)
        return {
          teamId: p.teamId,
          power: p.score,
          wins: rec?.wins ?? 0,
          losses: rec?.losses ?? 0,
          ties: rec?.ties ?? 0,
          pointsFor: p.pointsPerWeek * p.weeksPlayed,
        }
      }),
      weeksPlayed,
    ).map((l) => [l.teamId, l]),
  )

  const ranked = [...input.power].sort((a, b) => b.score - a.score)
  const cards: IssueCard[] = ranked.map((p, i) => {
    const rank = i + 1
    const rec = recordBy.get(p.teamId)
    const luck = luckBy.get(p.teamId)
    // Movement against last week's board, or — in the first weekly
    // issue, where there is no last week — against the projection the
    // preseason published. Labelled either way, so a reader is never
    // guessing what the arrow is measured from.
    const lastWeek = input.previousPowerRank?.(p.teamId)
    const prior = lastWeek ?? input.fallbackPriorRank?.(p.teamId)
    const moveLabel = lastWeek !== undefined ? 'since last week' : 'since preseason'
    const notes: string[] = []

    // WHAT THE ROW SAYS ABOUT THIS TEAM, not what all-play means.
    // Every row used to carry the same sentence defining all-play —
    // ten times in a ten-team league, twelve in a twelve — under a
    // support paragraph that had already explained it. The definition
    // belongs once, at the top; the row owes the reader whatever is
    // true of THIS team and nobody else.
    const luckLine = luck ? describeLuck(luck, input.teamName(p.teamId)) : null
    if (luckLine) notes.push(luckLine)
    const record = rec ? `${rec.wins}-${rec.losses}${rec.ties ? `-${rec.ties}` : ''}` : null
    const allPlay = `${p.allPlayWins}-${p.allPlayLosses} all-play`
    notes.push(
      record
        ? `${record} on the season, ${allPlay}, ${round1(p.pointsPerWeek)} a week.`
        : `${allPlay}, ${round1(p.pointsPerWeek)} a week.`,
    )

    return {
      teamId: p.teamId,
      rank,
      fieldSize: field,
      teamName: input.teamName(p.teamId),
      tier: tierFor(rank, field),
      statValue: `${p.score}`,
      statLabel: 'power score',
      movement:
        prior !== undefined && prior !== rank
          ? { places: prior - rank, label: moveLabel }
          : undefined,
      chips: [
        ...(rec
          ? [{ value: `${rec.wins}-${rec.losses}${rec.ties > 0 ? `-${rec.ties}` : ''}`, label: 'record' }]
          : []),
        { value: `${p.allPlayWins}-${p.allPlayLosses}`, label: 'all-play' },
        { value: `${round1(p.pointsPerWeek)}`, label: 'pts / week' },
      ],
      notes,
      ...visual(input, p.teamId),
    }
  })

  return {
    id: 'power-rankings',
    eyebrow: 'Power rankings',
    ...(ranked[0] ? { visual: artFor(input, [ranked[0].teamId]) } : {}),
    headline:
      weeksPlayed < MIN_WEEKS_FOR_LUCK
        ? `The board after ${weeksPlayed} week${weeksPlayed === 1 ? '' : 's'}.`
        : 'Who is actually good.',
    support: [
      'What each team has done and what its roster projects to do. The done ' +
        'half is all-play — the record they would hold having played everyone, ' +
        'every week, which is what a points league is measured on.',
      // Say what it is running on. Every results component reads the
      // same games, so on a thin sample the projection carries the
      // board — without it a team projected first and held to one bad
      // week fell to eighth, which is a scoreboard, not a ranking.
      weeksPlayed < MIN_WEEKS_FOR_LUCK
        ? `With ${weeksPlayed} week${weeksPlayed === 1 ? '' : 's'} played the projection is ` +
          'carrying most of this. Results take over as they arrive.'
        : '',
    ]
      .filter(Boolean)
      .join(' '),
    cards,
    priority: 20,
  }
}

/** Trades this week. One deck, not one per trade. */
function tradesSection(input: WeeklyIssueInput, facts: WireFacts | null): IssueSection | null {
  if (!facts || facts.trades.length === 0) return null

  // One row per SIDE — a trade is argued about one side at a time, and
  // "what they got" is the sentence people actually say.
  const rows: IssueRow[] = facts.trades.flatMap((t) =>
    t.teamIds.map((teamId) => {
      const got = t.received.get(teamId) ?? []
      return {
        label: input.teamName(teamId),
        sub: got.length ? `Got ${got.join(', ')}` : 'Gave up the lot',
        ...visual(input, teamId),
      }
    }),
  )

  return {
    id: 'trades',
    eyebrow: 'Trades',
    headline:
      facts.trades.length === 1
        ? 'A trade went through.'
        : `${facts.trades.length} trades went through.`,
    support: 'What each side walked away with.',
    rows,
    priority: 30,
  }
}

/**
 * The wire — waivers, once they have run.
 *
 * Reads the most recent PROCESSING PERIOD rather than the week the
 * issue covers, and they are usually not the same. Claims made in
 * response to week N's results run on the Wednesday inside week N+1
 * and are stamped N+1 — so an issue about week N that filtered to week
 * N would show last Wednesday's wire and miss the one people actually
 * want to argue about. The support line names the period whenever it
 * differs, so the section cannot silently mislabel itself.
 */
function wireSection(input: WeeklyIssueInput, facts: WireFacts | null): IssueSection | null {
  if (!facts || facts.adds.length === 0) return null
  const period = facts.week === input.week ? '' : ` Week ${facts.week} claims.`
  return {
    id: 'the-wire',
    eyebrow: 'The wire',
    headline:
      facts.usesFaab && facts.faabSpent
        ? `$${facts.faabSpent} changed hands.`
        : `${facts.adds.length} claims went through.`,
    support:
      (facts.usesFaab
        ? 'Winning bids, biggest first — and what each one had to beat.'
        : 'Claims in the order they processed.') + period,
    rows: facts.adds.slice(0, 8).map((a) => {
      // The team line is the row's identity; what the bid beat is the
      // story. Both, when there is a story — the team alone when there
      // is not, rather than padding every row to the same length.
      const who = `${input.teamName(a.teamId)}${a.position ? ` · ${a.position}` : ''}`
      return {
        label: a.playerName,
        sub: who,
        note: describeContest(a),
        value: describeCost(a),
        imageUrl: input.playerImage?.(a.playerId) ?? undefined,
        ...visual(input, a.teamId),
      }
    }),
    priority: 40,
  }
}

/** The table as it stands, in the shape the rules read. */
function ruleTeams(input: WeeklyIssueInput): RuleTeam[] {
  const pf = new Map<string, number>()
  for (const s of input.weeklyScores ?? []) pf.set(s.teamId, (pf.get(s.teamId) ?? 0) + s.points)
  const recordBy = new Map((input.records ?? []).map((r) => [r.teamId, r]))
  return input.power.map((p) => {
    const r = recordBy.get(p.teamId)
    return {
      teamId: p.teamId,
      divisionId: input.teamDivision?.(p.teamId),
      wins: r?.wins ?? 0,
      losses: r?.losses ?? 0,
      ties: r?.ties ?? 0,
      // Without weekly scores, power stands in for points as a tiebreak:
      // it still separates two equal records the right way round.
      pointsFor: pf.get(p.teamId) ?? p.score,
    }
  })
}

const gamesBack = (t: RuleTeam, ref: RuleTeam) => ((ref.wins - t.wins) + (t.losses - ref.losses)) / 2

function describeGames(n: number): string {
  if (n === 0.5) return 'half a game'
  if (n === 1) return 'a game'
  return `${n} games`
}

const recordText = (t: RuleTeam) => `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''}`

function divisionName(input: WeeklyIssueInput, id: string | undefined): string | undefined {
  if (!id) return undefined
  return input.divisions?.find((d) => d.id === id)?.name
}

/** Playoff odds, when the league publishes a schedule and has rules to
 *  play it out under. Computed once and shared by the race and the
 *  odds sections, so they cannot disagree. */
function oddsFor(input: WeeklyIssueInput): OddsResult | null {
  const rules = effectiveRules(input.rules, input.playoffCutoff)
  const endWeek = input.regularSeasonEndWeek
  if (!rules || !endWeek || !input.schedule?.length || !input.weeklyScores?.length) return null
  if (input.week >= endWeek) return null
  return computePlayoffOdds({
    teams: input.power.map((p) => ({ teamId: p.teamId, divisionId: input.teamDivision?.(p.teamId) })),
    records: input.records ?? [],
    weeklyScores: input.weeklyScores,
    schedule: input.schedule,
    week: input.week,
    regularSeasonEndWeek: endWeek,
    rules,
  })
}

/**
 * The race: the table as the league's rules read it, today.
 *
 * Divisional leagues are drawn division by division, because "top three
 * in each division" is a different race from "top six" — the West's
 * third-place team can be in while the East's fourth, with a better
 * record, is out. Bye, playoff, promotion and relegation spots are
 * marked on every row.
 *
 * Gated on the stretch (five weeks out onward). A league with stakes at
 * both ends (relegation, promotion) always has a race worth printing in
 * that window; one with only a playoff line needs that line to be close.
 */
function playoffSection(input: WeeklyIssueInput, clinch: ClinchResult | null = null): IssueSection | null {
  const rules = effectiveRules(input.rules, input.playoffCutoff)
  const endWeek = input.regularSeasonEndWeek
  if (!rules?.playoffs || !endWeek || input.power.length < 4) return null

  const remaining = endWeek - input.week
  if (remaining < 0 || remaining > 5) return null

  const teams = ruleTeams(input)
  const divisional = isDivisional(rules, teams)
  const outcomes = seasonOutcomes(teams, rules)
  const ranked = rankTeams(teams)

  // Each group is a list of teams and the size of its playoff field.
  const groups: { divisionId?: string; teams: RuleTeam[]; spots: number }[] =
    divisional && rules.playoffs.perDivision
      ? [...ranked.byDivision.entries()]
          .map(([divisionId, list]) => ({ divisionId, teams: list, spots: rules.playoffs!.perDivision! }))
          .sort((a, b) => (a.divisionId ?? '').localeCompare(b.divisionId ?? ''))
      : [{ teams: ranked.overall, spots: rules.playoffs.overall ?? rules.playoffs.perDivision ?? 0 }]

  // The bubble in each group: the last team in and the first out.
  const bubbles = groups
    .filter((g) => g.spots > 0 && g.teams.length > g.spots)
    .map((g) => {
      const lastIn = g.teams[g.spots - 1]
      const firstOut = g.teams[g.spots]
      return { group: g, lastIn, firstOut, gap: gamesBack(firstOut, lastIn) }
    })
    .sort((a, b) => a.gap - b.gap)
  if (bubbles.length === 0) return null
  const tightest = bubbles[0]

  const hasStakes = !!(rules.relegation || rules.promotion || rules.byes)
  if (!input.rules && !hasStakes && tightest.gap > remaining) return null

  const rows: IssueRow[] = []
  for (const g of groups) {
    const lastIn = g.teams[Math.max(0, g.spots - 1)]
    g.teams.forEach((t, i) => {
      const o = outcomes.get(t.teamId)!
      const zone = zoneOf(o)
      // Where the team sits today, and, once it is proven, that it is
      // settled. "Clinched" only ever comes from clinch.ts, which counts
      // a tie on record against the team.
      const lock = clinch?.locks.get(t.teamId)
      const tags: string[] = []
      if (lock?.promotion?.clinched) tags.push('Promoted')
      else if (o.promoted) tags.push('Promotion')
      if (lock?.bye?.clinched) tags.push('Bye clinched')
      else if (o.bye) tags.push('Bye')
      else if (lock?.playoff?.clinched) tags.push('Clinched')
      else if (o.playoff) tags.push('In')
      if (lock?.safety?.eliminated) tags.push('Relegated')
      else if (o.relegated) tags.push('Relegation')
      if (!o.playoff && !o.relegated) {
        if (lock?.playoff?.eliminated) tags.push('Eliminated')
        else {
          const back = gamesBack(t, lastIn)
          tags.push(back <= 0 ? 'Out on points' : `${back % 1 === 0 ? back : back.toFixed(1)} back`)
        }
      }
      rows.push({
        lead: ordinal(i + 1),
        label: input.teamName(t.teamId),
        sub: tags.join(' · '),
        value: recordText(t),
        zone: zone === 'out' ? undefined : zone,
        group: divisional ? divisionName(input, g.divisionId) : undefined,
        ...visual(input, t.teamId),
      })
    })
  }

  const where = (b: (typeof bubbles)[number]) => {
    const name = divisional ? divisionName(input, b.group.divisionId) : undefined
    return name ? ` in the ${name}` : ''
  }
  const out = input.teamName(tightest.firstOut.teamId)
  const headline =
    remaining === 0
      ? 'The regular season is over. This is the field.'
      : tightest.gap <= 0
        ? `${out} are level with ${input.teamName(tightest.lastIn.teamId)} for the last spot${where(tightest)}, and out on points.`
        : `${out} are ${describeGames(tightest.gap)} out of the last playoff spot${where(tightest)}.`

  const weeksLine =
    remaining === 0
      ? ''
      : remaining === 1
        ? 'One week left.'
        : `${remaining} weeks left.`

  return {
    id: 'playoff-picture',
    eyebrow: 'The race',
    visual: artFor(input, [tightest.firstOut.teamId]),
    headline,
    support: [describeRules(rules, divisional), weeksLine].filter(Boolean).join(' '),
    rows,
    priority: 25,
  }
}

/**
 * The odds, and who moved them.
 *
 * Leads on the week's biggest swing in playoff odds, because that is
 * the race in one number: not where a team sits, but how much Sunday
 * changed its chances. Every team gets a row with its odds and the
 * change, plus its bye, promotion or relegation odds where the league
 * has them.
 *
 * Gated on a real week to compare against (week four onward, when a
 * week-ago model is more than noise) and on something having moved.
 */
const MIN_ODDS_WEEK = 4
const MIN_HEADLINE_SWING = 0.03

function oddsSection(
  input: WeeklyIssueInput,
  odds: OddsResult | null,
  clinch: ClinchResult | null = null,
): IssueSection | null {
  if (!odds?.before || input.week < MIN_ODDS_WEEK) return null
  const rules = effectiveRules(input.rules, input.playoffCutoff)
  const endWeek = input.regularSeasonEndWeek
  if (!rules || !endWeek) return null
  const remaining = endWeek - input.week

  const teams = ruleTeams(input)
  const divisional = isDivisional(rules, teams)
  const byId = new Map(teams.map((t) => [t.teamId, t]))

  const swings = [...odds.now.entries()]
    .map(([teamId, now]) => {
      const before = odds.before!.get(teamId)!
      return { teamId, now, before, delta: now.playoff - before.playoff }
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
  const top = swings[0]
  if (!top || Math.abs(top.delta) < MIN_HEADLINE_SWING) return null

  const name = input.teamName(top.teamId)
  const headline = `${name}'s playoff odds went ${top.delta > 0 ? 'up' : 'down'} from ${formatOdds(top.before.playoff)} to ${formatOdds(top.now.playoff)}.`

  const extras: string[] = []
  const second = swings[1]
  if (second && Math.abs(second.delta) >= MIN_HEADLINE_SWING) {
    extras.push(
      `${input.teamName(second.teamId)} went ${second.delta > 0 ? 'up' : 'down'} from ${formatOdds(second.before.playoff)} to ${formatOdds(second.now.playoff)}.`,
    )
  }
  if (rules.relegation) {
    const danger = [...odds.now.entries()]
      .filter(([, o]) => o.relegated > 0 && o.relegated < 1)
      .sort((a, b) => b[1].relegated - a[1].relegated)[0]
    if (danger) {
      const to = rules.relegation.to ? ` to ${rules.relegation.to}` : ''
      extras.push(`${input.teamName(danger[0])} are ${formatOdds(danger[1].relegated)} to be relegated${to}.`)
    }
  }
  extras.push(
    `Each team's odds come from playing out the last ${remaining === 1 ? 'week' : `${remaining} weeks`} thousands of times under the league's rules.`,
  )

  const pts = (d: number) => Math.round(Math.abs(d) * 100)
  const rows: IssueRow[] = [...swings]
    .sort((a, b) => b.now.playoff - a.now.playoff || b.now.bye - a.now.bye || a.now.relegated - b.now.relegated)
    .map(({ teamId, now, before, delta }) => {
      const t = byId.get(teamId)
      const div = divisional ? divisionName(input, t?.divisionId) : undefined
      const change =
        pts(delta) === 0
          ? `Unchanged from last week.`
          : `${delta > 0 ? 'Up' : 'Down'} ${pts(delta)} from ${formatOdds(before.playoff)}.`
      const lock = clinch?.locks.get(teamId)
      const more: string[] = []
      if (lock?.bye?.clinched) more.push('Bye clinched.')
      else if (rules.byes && now.bye >= 0.005 && !lock?.bye?.eliminated) more.push(`Bye ${formatOdds(now.bye)}.`)
      if (lock?.promotion?.clinched) more.push('Promoted.')
      else if (rules.promotion && now.promoted >= 0.005 && !lock?.promotion?.eliminated) more.push(`Promotion ${formatOdds(now.promoted)}.`)
      if (lock?.safety?.eliminated) more.push('Relegated.')
      else if (rules.relegation && now.relegated >= 0.005 && !lock?.safety?.clinched) more.push(`Relegation ${formatOdds(now.relegated)}.`)
      return {
        label: input.teamName(teamId),
        sub: [div, t ? recordText(t) : undefined].filter(Boolean).join(' · '),
        value: lock?.playoff?.clinched ? 'Clinched' : lock?.playoff?.eliminated ? 'Out' : formatOdds(now.playoff),
        note: [change, ...more].join(' '),
        ...visual(input, teamId),
      }
    })

  return {
    id: 'playoff-odds',
    eyebrow: 'The odds',
    visual: artFor(input, [top.teamId]),
    headline,
    support: extras.join(' '),
    rows,
    priority: 24,
  }
}

/** Clinching, proven: every remaining outcome, ties on record counted
 *  against the team. Null when too many games remain to check them all. */
function clinchFor(input: WeeklyIssueInput): ClinchResult | null {
  const rules = effectiveRules(input.rules, input.playoffCutoff)
  const endWeek = input.regularSeasonEndWeek
  if (!rules || !endWeek || !input.schedule?.length || input.week >= endWeek) return null
  return computeClinch({
    teams: input.power.map((p) => ({ teamId: p.teamId, divisionId: input.teamDivision?.(p.teamId) })),
    records: input.records ?? [],
    schedule: input.schedule,
    week: input.week,
    regularSeasonEndWeek: endWeek,
    rules,
  })
}

const GOAL_VERB: Record<Goal, string> = {
  playoff: 'clinch a playoff spot',
  bye: 'clinch a bye',
  promotion: 'clinch promotion',
  safety: 'stay up',
}

/** "A, B and C" */
function listNames(names: string[]): string {
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

const CARD_HEADING: Record<Goal, string> = {
  playoff: 'Clinches a playoff spot with',
  bye: 'Clinches a 1st-round bye with',
  promotion: 'Clinches promotion with',
  safety: 'Stays up with',
}

/** "Win both", "Win either game", "Win 2 of 3": a path's own wins. */
function ownLabel(wins: number, own: number): string {
  if (wins === 0) return 'Any result'
  if (wins === own) return own === 1 ? 'Win' : own === 2 ? 'Win both' : 'Win out'
  if (wins === 1 && own === 2) return 'Win either game'
  return `Win ${wins} of ${own}`
}

/** One condition, as the card draws it. */
function conditionPart(input: WeeklyIssueInput, c: Condition): ScenarioPart {
  const team = input.teamName(c.teamId)
  if (c.kind === 'loses') return { team, after: ' loss' }
  if (c.lead == null) return { before: 'Stay ahead of ', team, after: ' in total points' }
  return c.lead >= 0
    ? { before: 'Stay ahead of ', team, after: ` in total points (lead: ${c.lead.toFixed(2)})` }
    : { before: 'Pass ', team, after: ` in total points (behind: ${(-c.lead).toFixed(2)})` }
}

/** The other team's half of a multi-week path: "Game of Throws lose both". */
function pathPart(input: WeeklyIssueInput, other: NonNullable<Path['other']>): ScenarioPart {
  const losses = other.games - other.maxWins
  const after = other.games === 1
    ? ' loss'
    : losses === other.games
      ? other.games === 2 ? ' lose both' : ' lose out'
      : losses === 1 ? ' drop one' : ` drop ${losses}`
  return { team: input.teamName(other.teamId), after }
}

const partText = (p: ScenarioPart) => `${p.before ?? ''}${p.team ?? ''}${p.after ?? ''}`

/** The card as one plain line, for present mode and the share card. */
function cardText(card: ScenarioCard): string {
  if (card.fallback) return `${card.heading}: ${card.fallback}`
  const blocks = card.blocks.map((b) =>
    b.anyOf.length ? `${b.own}, plus ${b.anyOf.map((c) => c.map(partText).join(' and ')).join(', or ')}` : b.own)
  return `${card.heading}: ${blocks.join('. Or: ')}.`
}

/** Past this many games in the final week (16 teams), the exact search
 *  can take seconds on a phone; the paths stand in. */
const MAX_EXACT_GAMES = 8
const FALLBACK = 'Still alive, but needs help from other results.'

/**
 * What it takes: one card per team with anything still open. "Clinches
 * a playoff spot with: Win. Or: Lose, plus stay ahead of Gridiron Man
 * in total points (lead: 67.30)."
 *
 * In the final week every way the games can go is checked, and a tie on
 * record becomes a points race the reader can watch. Earlier, the
 * simpler paths from computeClinch stand in. Every line guarantees what
 * it says; nothing here is a hope.
 */
function whatItTakesSection(
  input: WeeklyIssueInput,
  clinch: ClinchResult | null,
  odds: OddsResult | null = null,
): IssueSection | null {
  if (!clinch) return null
  const rules = effectiveRules(input.rules, input.playoffCutoff)
  const endWeek = input.regularSeasonEndWeek
  if (!rules || !endWeek) return null
  const remaining = endWeek - input.week

  const chance = (teamId: string, goal: Goal): number | undefined => {
    const o = odds?.now.get(teamId)
    if (!o) return undefined
    return goal === 'playoff' ? o.playoff
      : goal === 'bye' ? o.bye
        : goal === 'promotion' ? o.promoted
          : 1 - o.relegated
  }

  const finalGames = (input.schedule ?? []).filter((g) => g.week === endWeek)
  const exact = remaining === 1 && finalGames.length > 0 && finalGames.length <= MAX_EXACT_GAMES
  // Points from the weekly scores only: the power fallback separates
  // ties the right way round but is not a figure to print as a lead.
  const pointsFor = input.weeklyScores?.length
    ? input.weeklyScores.reduce((m, s) => m.set(s.teamId, (m.get(s.teamId) ?? 0) + s.points), new Map<string, number>())
    : undefined
  const scenarioInput = {
    teams: input.power.map((p) => ({ teamId: p.teamId, divisionId: input.teamDivision?.(p.teamId) })),
    records: input.records ?? [],
    games: finalGames,
    rules,
    pointsFor,
  }
  const table = new Map(ruleTeams(input).map((t) => [t.teamId, t]))

  const cardFor = (teamId: string, goal: Goal): ScenarioCard => {
    const heading = CARD_HEADING[goal]
    if (exact) {
      const blocks = finalWeekScenarios(scenarioInput, teamId, goal)
      if (!blocks) return { heading, blocks: [], fallback: FALLBACK }
      return {
        heading,
        blocks: blocks.map((b) => ({
          own: b.own === 'win' ? 'Win' : 'Lose',
          anyOf: b.anyOf.map((c) => c.map((x) => conditionPart(input, x))),
        })),
      }
    }
    const paths = clinch.paths.get(teamId)?.[goal] ?? []
    if (!paths.length) return { heading, blocks: [], fallback: FALLBACK }
    const own = clinch.gamesLeft.get(teamId) ?? 0
    const blocks: ScenarioCard['blocks'] = []
    for (const p of [...paths].sort((a, b) => b.wins - a.wins)) {
      const label = ownLabel(p.wins, own)
      let block = blocks.find((b) => b.own === label)
      if (!block) { block = { own: label, anyOf: [] }; blocks.push(block) }
      if (p.other) block.anyOf.push([pathPart(input, p.other)])
    }
    // An own result that does it alone needs no list under it.
    for (const b of blocks) if (paths.some((p) => !p.other && ownLabel(p.wins, own) === b.own)) b.anyOf = []
    return { heading, blocks }
  }

  const rows: (IssueRow & { drama: number; firstGoal: Goal })[] = []
  for (const p of input.power) {
    const lock = clinch.locks.get(p.teamId)
    if (!lock) continue
    const open = (['promotion', 'bye', 'playoff', 'safety'] as Goal[])
      .filter((g) => lock[g] && !lock[g]!.clinched && !lock[g]!.eliminated)
    if (!open.length) continue
    const cards = open.map((g) => cardFor(p.teamId, g))
    const t = table.get(p.teamId)
    const name = input.teamName(p.teamId)
    const prs = open.map((g) => chance(p.teamId, g)).filter((x): x is number => x != null)
    rows.push({
      label: p.teamId === input.viewerTeamId ? `${name} (You)` : name,
      sub: t ? recordText(t) : undefined,
      note: cards.map(cardText).join(' '),
      scenarios: cards,
      ...visual(input, p.teamId),
      drama: prs.length ? Math.min(...prs.map((x) => Math.abs(x - 0.5))) : 0.5,
      firstGoal: open[0],
    })
  }
  if (rows.length === 0) return null
  rows.sort((a, b) =>
    Number(b.teamId === input.viewerTeamId) - Number(a.teamId === input.viewerTeamId) || a.drama - b.drama)

  // Already settled, grouped: "A and B are in. C is relegated."
  const group = (pred: (l: NonNullable<ReturnType<ClinchResult['locks']['get']>>) => boolean) =>
    input.power.filter((p) => { const l = clinch.locks.get(p.teamId); return !!l && pred(l) })
      .map((p) => input.teamName(p.teamId))
  const promoted = group((l) => !!l.promotion?.clinched)
  const byes = group((l) => !!l.bye?.clinched && !l.promotion?.clinched)
  const inField = group((l) => !!l.playoff?.clinched && !l.bye?.clinched && !l.promotion?.clinched)
  const relegated = group((l) => !!l.safety?.eliminated)
  // Team names take a plural verb throughout the issue ("Game of
  // Throws are"), so a lone team does too.
  const settled = [
    promoted.length ? `${listNames(promoted)} are promoted.` : '',
    byes.length ? `${listNames(byes)} have a bye.` : '',
    inField.length ? `${listNames(inField)} are in.` : '',
    relegated.length ? `${listNames(relegated)} are relegated.` : '',
  ].filter(Boolean)

  const lead = rows[0]
  const leadName = input.teamName(lead.teamId!)
  const first = lead.scenarios![0].blocks[0]
  const headline = first && first.anyOf.length === 0 && first.own !== 'Any result'
    ? `${leadName} ${GOAL_VERB[lead.firstGoal]} if they ${first.own.toLowerCase()}.`
    : `${leadName} can still ${GOAL_VERB[lead.firstGoal]}.`

  return {
    id: 'what-it-takes',
    eyebrow: 'What it takes',
    visual: artFor(input, [lead.teamId!]),
    headline,
    support: [
      settled.length ? `Already settled: ${settled.join(' ')}` : '',
      `Every way the last ${remaining === 1 ? 'week' : `${remaining} weeks`} can go, checked.`,
    ].filter(Boolean).join(' '),
    rows: rows.map(({ drama: _d, firstGoal: _g, ...r }) => r),
    priority: 26,
  }
}

/**
 * Returns null when the week produced nothing worth an issue.
 *
 * Better silence than an issue that opens on "nothing happened".
 */
/**
 * Which story earns the cover.
 *
 * RARITY, NOT SECTION ORDER. The results section always led, and its
 * headline was always the week's highest score — a thing that happens
 * every week by definition. So every league published the same shape
 * of cover on the same morning, which is the loudest way a generated
 * page announces itself.
 *
 * A record changing hands happens once or twice a season. A game
 * inside a point, about as often. Those earn the front; "somebody
 * scored the most" is the floor. Whichever section owns the rarest
 * thing that actually happened is moved to the top, and the page
 * leads with it.
 *
 * Note the scores are about HOW OFTEN, not how loud. A blowout is
 * more spectacular than an upset and rarer than a high score, and
 * sits between them.
 */
function promoteCover(
  sections: IssueSection[],
  input: WeeklyIssueInput,
  biggestOddsSwing = 0,
): void {
  const finals = (input.results ?? []).filter((m) => m.status === 'final')
  const margins = finals.map((m) => Math.abs(m.homeScore - m.awayScore))
  const closest = margins.length ? Math.min(...margins) : Infinity
  const widest = margins.length ? Math.max(...margins) : 0

  const has = (id: string) => sections.find((s) => s.id === id)
  const record = has('record-book')
  const upset = has('upset')

  const candidates: { id: string; score: number }[] = []
  // A record that MOVED, not one merely being chased.
  if (record && record.priority === 18) candidates.push({ id: 'record-book', score: 100 })
  if (upset) candidates.push({ id: 'upset', score: upset.eyebrow === 'The heist' ? 90 : 55 })
  // A swing of 40 points or more in a team's playoff odds is a once- or
  // twice-a-season week for that team: rarer than a high score.
  if (has('playoff-odds') && biggestOddsSwing >= 0.4) {
    candidates.push({ id: 'playoff-odds', score: 70 })
  }
  if (closest < 1) candidates.push({ id: 'results', score: 85 })
  else if (widest >= 60) candidates.push({ id: 'results', score: 60 })
  else candidates.push({ id: 'results', score: 10 })

  const winner = candidates.sort((a, b) => b.score - a.score)[0]
  if (!winner) return
  const lead = has(winner.id)
  if (lead) lead.priority = 0
}

export function buildWeeklyIssue(input: WeeklyIssueInput): Issue | null {
  // WHICH PROCESSING PERIOD THE WIRE COVERS.
  //
  // Claims answering week N's results run on the Wednesday inside week
  // N+1, so the wire worth reading is usually one week AHEAD of the
  // issue. Taking the log's most recent period gets that right on a
  // live league — and badly wrong on a stale or archived one, where it
  // reached into the playoffs and put week 17's claims under a week 14
  // headline. So: the latest period, but only within a week of what is
  // being written about; otherwise the issue's own week.
  const latest = Math.max(
    ...(input.transactions ?? []).map((t) => t.week).filter(Number.isFinite),
    -Infinity,
  )
  // THE MOST RECENT RUN, not a week. Sleeper stamps a claim with the
  // `leg` it was submitted in, but a waiver run settles everything
  // outstanding at once — one Wednesday run in the captured league
  // settled a $15 claim stamped leg 1 and a $1 claim stamped leg 2 in
  // the same second. Asking for `week + 1` got the $1 half and
  // headlined the issue "$1 changed hands" on a week somebody had
  // spent fifteen. See `latestWireRun`.
  //
  // WAIT FOR THE WIRE still holds: the issue covering week N publishes
  // on the Tuesday of week N+1, before waivers have run. The guard is
  // now freshness rather than week arithmetic — the run has to be
  // newer than anything that had already settled when the week's games
  // finished, which on a stale or archived league is never true.
  void latest
  // The run has to be THIS week's. A run reports into the week after
  // the one being written about — claims answering week N's results
  // settle on the Wednesday inside week N+1 — so that is the only run
  // worth printing.
  //
  // Both ends matter. Without the lower bound the section fires on the
  // Tuesday, reprinting claims everyone saw days ago as news. Without
  // the upper bound an archived league reaches forward and puts week
  // 17's playoff claims under a week 14 headline. A run is stamped by
  // the LATEST week among its claims, because one run settles claims
  // submitted across more than one leg.
  const run = latestWireRun(input.transactions)
  const runWeek = run.length
    ? Math.max(...run.map((t) => t.week).filter(Number.isFinite))
    : NaN
  const wire = runWeek === input.week + 1 ? buildWireFacts(run) : null

  const odds = oddsFor(input)
  const clinch = clinchFor(input)
  const sections = [
    resultsSection(input),
    upsetSection(input),
    recordSection(input),
    powerSection(input),
    oddsSection(input, odds, clinch),
    playoffSection(input, clinch),
    whatItTakesSection(input, clinch, odds),
    tradesSection(input, wire),
    wireSection(input, wire),
  ].filter((s): s is IssueSection => s !== null)

  if (sections.length === 0) return null
  const biggestOddsSwing = odds?.before
    ? Math.max(
        0,
        ...[...odds.now].map(([id, o]) => Math.abs(o.playoff - (odds.before!.get(id)?.playoff ?? o.playoff))),
      )
    : 0
  promoteCover(sections, input, biggestOddsSwing)

  const weeksPlayed = input.power[0]?.weeksPlayed ?? input.week
  return {
    leagueName: input.leagueName,
    season: input.season,
    week: input.week,
    basis:
      input.power.length > 0
        ? `all-play power · ${weeksPlayed} week${weeksPlayed === 1 ? '' : 's'} played`
        : 'results',
    sections: orderSections(sections),
  }
}
