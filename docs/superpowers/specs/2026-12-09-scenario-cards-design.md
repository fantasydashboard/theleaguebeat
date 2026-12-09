# Scenario cards for What it takes

Short design. Approved approach: exact scenarios in the final week.

## Why
Josh wants What it takes to read like the clinch cards league managers
already know from Sleeper: one card per team, the team's own result,
then "plus any one of these" combinations. Today's section is sentences,
capped at eight, and it treats every tie on record as a loss, so it
drops the scenarios that turn on points, which in the last week are
often the whole story.

## Goals
- One card per team with something still open (option a: every team,
  no cap). The reader's own team first.
- Goals: playoff spot, 1st-round bye, promotion ("Clinches ... with"),
  and relegation ("Stays up with").
- Final week: exact. Every game outcome, plus "stay ahead of X in total
  points (lead: N)" for teams that can finish level on record.
- Two or more weeks left: today's paths (own wins, plus one other
  team), drawn in the same card look.
- Settled teams stay on one "Already settled" line.

## Non-goals
- Predicting points. "Stay ahead in points" is a condition, not a guess.
- Live in-game updates.
- Platform tiebreaks beyond points for (head-to-head, division record).

## Anti-goals
- A card that claims a clinch that is not one. Every combo listed must
  guarantee the goal in every outcome it covers.
- Lists so long they cannot be read on a phone: drop any combo another
  listed one already covers.

## Approaches
1. **Exact, final week only (picked).** Enumerate game results and the
   pairwise points orders that matter; keep the shortest guaranteeing
   combos. Earlier weeks keep today's paths.
2. Exact for every remaining week. Lists balloon and the search is slow
   with two weeks left.
3. Today's paths plus a points condition. Cheap, but misses combos that
   need two other results.

## Design
- `clinch.ts` gains `scenarios(goal)` for the final week:
  - Literals: each game's winner; for each pair that can tie on record,
    who finishes ahead on points (inconsistent orders discarded).
  - A combo is a set of literals that guarantees the goal in every full
    outcome consistent with it. Keep minimal combos only, grouped by
    the team's own result ("Win" / "Lose").
  - "Win" alone guaranteeing it shows as just "Win", no list.
- Card row: team, record, then per open goal a heading, the own-result
  line, and a numbered list. Points literals read "Stay ahead of X in
  total points (lead: 67.30)"; the lead is the current points-for gap.
- The odds band (3 to 97%) no longer filters cards: every open goal gets
  one. The cap of eight goes.

## Builder's calls
- Exact rendering and CSS of the card, matching the Issue's look.
- How "the reader's team" is found (existing viewer-team code).
- Order of the other cards (tightest odds first is the default).
