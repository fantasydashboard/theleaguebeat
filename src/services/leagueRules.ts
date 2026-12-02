/**
 * Read a league's admin-set rules (playoff spots, byes, relegation,
 * promotion). Schema: supabase/migrations/20261202_league_rules.sql
 *
 * Returns null when none are set, when Supabase is not configured, or
 * on any error (including the table not existing yet): the issue then
 * falls back to the platform's own playoff count.
 */
import { supabase } from '@/lib/supabase'
import type { LeagueRules } from '@/editorial/points/leagueRules'

// One read per league per page load: the issue is rebuilt several times
// as lazy data lands, and the rules do not change in between.
const cache = new Map<string, Promise<LeagueRules | null>>()

export function fetchLeagueRules(leagueRowId: string | undefined): Promise<LeagueRules | null> {
  if (!supabase || !leagueRowId) return Promise.resolve(null)
  let hit = cache.get(leagueRowId)
  if (!hit) {
    hit = readLeagueRules(leagueRowId)
    cache.set(leagueRowId, hit)
  }
  return hit
}

async function readLeagueRules(leagueRowId: string): Promise<LeagueRules | null> {
  if (!supabase) return null
  try {
    const { data, error } = await supabase
      .from('league_rules')
      .select('rules')
      .eq('league_id', leagueRowId)
      .maybeSingle()
    if (error || !data) return null
    // The generated Database type predates this table.
    return ((data as { rules?: unknown }).rules ?? null) as LeagueRules | null
  } catch (e) {
    console.warn('[leagueRules] read failed', e)
    return null
  }
}
