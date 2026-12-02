-- League rules: how a league decides its season.
--
-- Platforms expose a playoff count and little else. These rules cover
-- what they cannot say: playoff spots per division, byes, relegation and
-- promotion between linked leagues. Set by an admin, read by everyone
-- who can see the issue (the rules are not private: they are printed on
-- the page).
--
-- Shape of `rules` (every key optional; a slot is per division, overall,
-- or both):
--   {
--     "playoffs":   { "perDivision": 3 } | { "overall": 6 },
--     "byes":       { "perDivision": 1 } | { "overall": 2 },
--     "relegation": { "perDivision": 1, "to": "Futures Football League" },
--     "promotion":  { "overall": 1, "to": "League of Record" }
--   }
--
-- Run in the Supabase SQL editor. Safe to run twice.

create table if not exists public.league_rules (
  league_id uuid primary key references public.leagues(id) on delete cascade,
  rules jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.league_rules enable row level security;

-- Readable by anyone, including signed-out readers of a shared issue.
-- No insert/update/delete policies: only the service role (the SQL
-- editor) writes rules.
drop policy if exists "League rules are readable" on public.league_rules;
create policy "League rules are readable" on public.league_rules
  for select using (true);

-- Josh's leagues, 2026 season.
insert into public.league_rules (league_id, rules) values
  -- League of Record
  ('ff1e34ca-2523-442e-a79b-43e83bbfa2fc',
   '{"playoffs":{"perDivision":3},"byes":{"perDivision":1},"relegation":{"perDivision":1,"to":"Futures Football League"}}'),
  -- Dynasty Champs
  ('80c6d734-0a7a-4e54-ab4d-a15156d9c5cf',
   '{"playoffs":{"perDivision":3},"byes":{"perDivision":1}}'),
  -- Futures Football League
  ('a8817860-036d-4958-8aca-d1d388019123',
   '{"playoffs":{"overall":6},"byes":{"overall":2},"relegation":{"overall":2},"promotion":{"overall":1,"to":"League of Record"}}')
on conflict (league_id) do update set rules = excluded.rules, updated_at = now();
