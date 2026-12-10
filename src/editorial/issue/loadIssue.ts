/**
 * One entry point for "the issue for this league, right now".
 *
 * The page and present mode both call this, which is what stops them
 * describing the same week differently. It is also the only place that
 * decides WHICH issue a league is due — before kickoff the preseason
 * one, after it the weekly one — so that judgement lives once instead
 * of in every caller.
 *
 * The split is on evidence, not on the calendar: a league with a
 * completed week gets the weekly issue because there are results to
 * write about, and one without gets the preseason issue because
 * projections are all that exist. A date would be wrong for every
 * league that drafts late or plays a short season.
 */
import { computePointsPowerScores } from '../points/powerScore'
import { previousPowerRanks } from '../points/previousBoard'
import { buildWeeklyIssue } from './buildWeeklyIssue'
import { loadPreseasonIssue } from './loadPreseasonIssue'
import type { Issue } from './types'
import type { LeagueDataH2HPoints } from '../types'
import type { HeadToHead } from '../points/headToHead'
import type { LeagueRules } from '../points/leagueRules'

export interface IssueTeamVisual {
  name: string
  avatarUrl?: string
  avatarColor?: string
  ownerInitials?: string
}

export interface LoadIssueArgs {
  data: LeagueDataH2HPoints
  leagueName: string
  platform: string
  /** The platform's own league id — Sleeper's, ESPN's, Yahoo's. */
  platformLeagueId: string
  teamName: (teamId: string) => string
  team?: (teamId: string) => IssueTeamVisual | undefined
  playerImage?: (playerId: string) => string | null | undefined
  /** The projection board, for the first weekly issue of a season —
   *  there is no previous week to rewind to. Arrives lazily. */
  fallbackPriorRank?: (teamId: string) => number | undefined
  /** All-time series records. Arrives lazily; the issue is richer
   *  when it lands and correct without it. */
  headToHead?: HeadToHead
  /** What each team's CURRENT roster projects to score in a week.
   *  The board blends it with results, so it reads what a team has
   *  done AND what it is now capable of. */
  projectedStrength?: (teamId: string) => number | undefined
  /** The league's admin-set rules (see fetchLeagueRules). Without them
   *  the race runs on the platform's flat playoff count. */
  rules?: LeagueRules | null
}

/** Whether a week has actually finished, which is what the weekly
 *  issue needs. Sleeper points accumulate live, so "everyone has
 *  scored" is not the same question. */
export function hasCompletedWeek(data: LeagueDataH2HPoints): boolean {
  return (data.weeklyScores ?? []).length > 0
}

export async function loadIssue(args: LoadIssueArgs): Promise<Issue | null> {
  const { data } = args

  if (!hasCompletedWeek(data)) {
    const picks = [...(data.draft?.picks ?? [])]
    if (picks.length === 0) return null
    return loadPreseasonIssue({
      leagueName: args.leagueName,
      season: data.currentSeason,
      platform: args.platform,
      platformLeagueId: args.platformLeagueId,
      picks,
      transactions: data.transactions,
      teamName: args.teamName,
      team: args.team,
      rosterPositions: data.rosterPositions,
      careers: data.careerRecords,
      // Completed seasons behind this one. `seasonHistory` only holds
      // finished seasons, so its length IS the count.
      seasonsPlayed: (data.seasonHistory ?? []).length,
    })
  }

  // In season everything the issue needs is already on the contract —
  // no projections fetch, so this resolves immediately.
  const power = computePointsPowerScores(data, { projectedStrength: args.projectedStrength })
  const weeks = [...new Set((data.weeklyScores ?? []).map((s) => s.week))]
  const coveredWeek = Math.max(...weeks)


  // Careers as they stood BEFORE the covered week, so the record
  // book can report what moved. `careerRecords` already includes the
  // in-progress season (Sleeper's roster.settings.wins updates as
  // weeks close), so the week is backed out of both wins and points
  // using the results the issue already has.
  const covered = data.previousWeekMatchups ?? []
  const wonThisWeek = new Set<string>()
  const scoredThisWeek = new Map<string, number>()
  for (const m of covered) {
    if (m.status !== 'final') continue
    scoredThisWeek.set(m.homeTeamId, m.homePoints)
    scoredThisWeek.set(m.awayTeamId, m.awayPoints)
    if (m.homePoints !== m.awayPoints) {
      wonThisWeek.add(m.homePoints > m.awayPoints ? m.homeTeamId : m.awayTeamId)
    }
  }
  const careersBefore = (data.careerRecords ?? []).map((c) => ({
    ...c,
    wins: c.wins - (c.teamId && wonThisWeek.has(c.teamId) ? 1 : 0),
    pointsFor: c.pointsFor - (c.teamId ? (scoredThisWeek.get(c.teamId) ?? 0) : 0),
  }))

  return buildWeeklyIssue({
    leagueName: args.leagueName,
    season: data.currentSeason,
    // The week the issue COVERS is the last one that finished, not the
    // one in progress. Publishing "Week 6" on Tuesday about week 5's
    // results is how an issue ends up misdating itself.
    week: coveredWeek,
    regularSeasonEndWeek: data.regularSeasonEndWeek,
    playoffCutoff: data.playoffCutoff,
    rules: args.rules,
    divisions: data.divisions,
    teamDivision: (teamId) => data.teams.find((t) => t.id === teamId)?.divisionId,
    schedule: data.schedule,
    weeklyScores: data.weeklyScores,
    viewerTeamId: data.teams.find((t) => t.isMyTeam)?.id,
    power,
    records: (data.standings ?? []).map((s) => ({
      teamId: s.teamId,
      wins: s.catWins,
      losses: s.catLosses,
      ties: s.catTies,
    })),
    // The one place that knows this is a points league: platform
    // matchups become normalised results here, so no section below has
    // to ask what sport it is describing. A category adapter maps
    // catWins into the same shape with render: 'categories'.
    results: (data.previousWeekMatchups ?? []).map((m) => ({
      id: m.id,
      homeTeamId: m.homeTeamId,
      awayTeamId: m.awayTeamId,
      status: m.status,
      homeScore: m.homePoints,
      awayScore: m.awayPoints,
      render: 'points' as const,
    })),
    transactions: data.transactions,
    careers: data.careerRecords,
    careersBefore,
    fallbackPriorRank: args.fallbackPriorRank,
    headToHead: args.headToHead,
    ownerOf: (teamId) => data.teams.find((t) => t.id === teamId)?.ownerId,
    seasonsPlayed: (data.seasonHistory ?? []).length,
    previousPowerRank: (() => {
      // Same projection as the current board, or the arrows compare
      // two different models. See previousPowerRanks.
      const prior = previousPowerRanks(data, args.projectedStrength)
      return prior ? (id: string) => prior.get(id) : undefined
    })(),
    // Platforms keep stray spaces in team names ("Black Panther "), which
    // printed as "Black Panther 's playoff odds".
    teamName: (id) => args.teamName(id).trim(),
    team: args.team,
    playerImage: args.playerImage,
  })
}
