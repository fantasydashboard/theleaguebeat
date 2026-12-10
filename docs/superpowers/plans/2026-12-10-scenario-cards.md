# Scenario Cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace What it takes' sentences with one card per team ("Clinches a playoff spot with: Win · plus any one of these"), exact in the final week including points races.

**Architecture:** The slot test inside `computeClinch` is lifted out as `inSlot` so a new pure module, `scenarios.ts`, can ask the same question with a per-team points tiebreak. `whatItTakesSection` turns scenarios (final week) or today's `Path`s (earlier weeks) into a `ScenarioCard[]` on each row; `IssueView` draws them.

**Tech Stack:** Vue 3, TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-09-scenario-cards-design.md`

## Global Constraints

- No em dashes in UI copy, code comments or commit messages.
- Team names take a plural verb ("Game of Throws are in").
- Every listed combo must guarantee the goal in every outcome it covers. Never list a hopeful one.
- Every team with an open goal gets a card. No cap, no odds filter.
- Viewer's team first, then tightest odds (|p - 0.5| ascending), unknown odds last.
- Run tests with `npx vitest run <path>`; type-check scoped: `npx vue-tsc --noEmit 2>&1 | grep -E "<files>"`.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push or deploy.

## Review Focus

1. **A team that plays its rival this week.** "Stay ahead of d in points" after losing to d is real and must be offered; "d loss" for a team playing d is just the own result and must not appear as a condition. (Task 2 test `own game is never a condition`.)
2. **Divisional slots (League of Record, Dynasty).** A points race with a team in another division must not appear for a per-division slot. (Task 2 test `division rivals only`.)
3. **Relegation direction.** For "Stays up with", staying ahead in points of the team below keeps you up; the inverted reading would list wrong combos. (Task 2 test `stays up on points`.)
4. **No weekly scores.** The lead figure must be omitted, not printed as NaN or 0.00. (Task 3 test `no lead without scores`.)
5. **Three teams level on record.** Getting in can take staying ahead of two teams at once; a search that stops at pairs misses it. (Task 2 test `three-way tie`.)

---

### Task 1: Lift the slot test out of computeClinch

**Files:**
- Modify: `src/editorial/points/clinch.ts:60-143`
- Test: `src/editorial/points/__tests__/clinch.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface Standing { w: number; l: number; t: number; div: string }
  /** Whether team i ends in the slot (for a bottom slot: is relegated).
   *  `winsTie(j)`: i finishes ahead of j when level on record. */
  export function inSlot(table: Standing[], i: number, slot: RuleSlot,
    fromBottom: boolean, divisional: boolean, winsTie: (j: number) => boolean): boolean
  ```

- [ ] **Step 1: Write the failing test** in `clinch.test.ts`:

```ts
describe('inSlot', () => {
  const t = (w: number, l: number, div = '') => ({ w, l, t: 0, div })
  const table = [t(9, 4), t(8, 5), t(8, 5), t(5, 8)]
  it('top slot: a tie on record goes the way winsTie says', () => {
    expect(inSlot(table, 1, { overall: 2 }, false, false, () => true)).toBe(true)
    expect(inSlot(table, 1, { overall: 2 }, false, false, () => false)).toBe(false)
  })
  it('bottom slot: winning the tie keeps you up', () => {
    const low = [t(9, 4), t(5, 8), t(5, 8)]
    expect(inSlot(low, 1, { overall: 1 }, true, false, () => true)).toBe(false)
    expect(inSlot(low, 1, { overall: 1 }, true, false, () => false)).toBe(true)
  })
})
```

- [ ] **Step 2:** `npx vitest run src/editorial/points/__tests__/clinch.test.ts` → FAIL, `inSlot` not exported.
- [ ] **Step 3: Implement `inSlot`.** Same slot logic as today's `holds.test` (per-division when divisional, else overall; any slot kind that admits the team counts). Top: `strictAbove + tied.filter(j => !winsTie(j)) < k`. Bottom: `strictBelow + tied.filter(j => winsTie(j)) < k`. Rewrite `holds` as: top `guaranteed = inSlot(.., () => false)`, `possible = inSlot(.., () => true)`; bottom `guaranteed = inSlot(.., () => true)`, `possible = inSlot(.., () => false)`. Move `Rec`'s `div` into `Standing`.
- [ ] **Step 4:** Run clinch tests → all PASS, including the four existing ones unchanged.
- [ ] **Step 5: Commit** `refactor(clinch): lift the slot test out as inSlot`.

### Task 2: Final-week scenarios

**Files:**
- Create: `src/editorial/points/scenarios.ts`
- Test: `src/editorial/points/__tests__/scenarios.test.ts`

**Interfaces:**
- Consumes: `inSlot`, `Standing` (Task 1); `Goal` from `clinch.ts`; `LeagueRules`, `isDivisional` from `leagueRules.ts`.
- Produces:
  ```ts
  export type Condition =
    | { kind: 'loses'; teamId: string }               // that team's game goes the other way
    | { kind: 'ahead'; teamId: string; lead?: number } // finish ahead of teamId on points; lead = my PF - theirs now
  /** `anyOf: []` means the own result alone guarantees it. */
  export interface ScenarioBlock { own: 'win' | 'loss'; anyOf: Condition[][] }
  export interface ScenarioInput {
    teams: readonly { teamId: string; divisionId?: string }[]
    records: readonly { teamId: string; wins: number; losses: number; ties: number }[]
    games: readonly { homeTeamId: string; awayTeamId: string }[] // the final week only
    rules: LeagueRules
    pointsFor?: ReadonlyMap<string, number>
  }
  /** null when the goal is already decided or no combo of up to
   *  MAX_CONDITIONS = 3 guarantees it. */
  export function finalWeekScenarios(input: ScenarioInput, teamId: string, goal: Goal): ScenarioBlock[] | null
  ```

- [ ] **Step 1: Write the failing tests.** Use the six-team fixture from `clinch.test.ts` (a 9-3 … f 3-9; games a-f, b-e, c-d; playoffs 3, bye 1, relegation 1), `pointsFor` a..f = 1500, 1450, 1400, 1380, 1300, 1200.
  - `win alone`: `finalWeekScenarios(x, 'c', 'playoff')` contains `{ own: 'win', anyOf: [] }`.
  - `own game is never a condition`: no condition anywhere in c's blocks has `kind: 'loses', teamId: 'd'`.
  - `points race after a loss`: c's blocks contain `{ own: 'loss', anyOf: [[{ kind: 'ahead', teamId: 'd', lead: 20 }]] }`.
  - `help from elsewhere`: a's bye blocks contain `{ own: 'win', anyOf: [] }` and `{ own: 'loss', anyOf: [[{ kind: 'loses', teamId: 'b' }], [{ kind: 'ahead', teamId: 'b', lead: 50 }]] }`.
  - `stays up on points`: with records e 4-8, f 4-8 and games e-a, f-b, c-d, e's safety `loss` block's `anyOf` contains `[{ kind: 'loses', teamId: 'f' }, { kind: 'ahead', teamId: 'f', lead: 100 }]`, and its `win` block's contains `[{ kind: 'ahead', teamId: 'f', lead: 100 }]`.
  - `division rivals only`: teams a,b,c in div 1 and d,e,f in div 2, `playoffs: { perDivision: 1 }`; no `ahead` condition in a's blocks names d, e or f.
  - `three-way tie`: rules `{ playoffs: { overall: 1 } }`, records a 9-3, b 8-4, c 9-3, d 3-9, games a-b, c-d; a's playoff `loss` block's `anyOf` contains `[{ kind: 'loses', teamId: 'c' }, { kind: 'ahead', teamId: 'b', lead: 50 }, { kind: 'ahead', teamId: 'c', lead: 100 }]` (pointsFor a 1500, b 1450, c 1400).
  - `minimal only`: no listed combo is a superset of another in the same block.
  - `decided`: `finalWeekScenarios(x, 'a', 'playoff')` is `null`.
- [ ] **Step 2:** `npx vitest run src/editorial/points/__tests__/scenarios.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement.** Only the card team's points ties matter: a place depends on how many teams finish above it, never on how others order among themselves (see the `holds` comment in clinch.ts), so ties not involving the team are worst case.

  ```
  for own in [win, loss]:
    lits = for each other game: two 'loses' literals (one per side)
         + 'ahead' for each j that can finish level with the team on record
           under this own result (and, when divisional and the slot is
           per-division only, j in the same division)
    found = []
    for size 0..3, for each subset S of lits (at most one literal per game):
      skip if some f in found is a subset of S
      guaranteed if for every outcome of the free games:
        inSlot(table, i, slot, fromBottom, divisional, j => S has ahead(j))
        (for 'safety': guaranteed = !inSlot(... fromBottom = true ...))
      if guaranteed: found.push(S)
    a block with the empty combo found is { own, anyOf: [] }
  ```
  Slots per goal match `computeClinch`'s `goals` list. Order combos by size, `ahead` literals last. `lead` comes from `pointsFor` rounded to 2 decimals; absent when `pointsFor` is absent. Return `null` when the goal is decided under every outcome, or when no block has a combo.
- [ ] **Step 4:** Run scenarios tests → PASS. Then the whole points folder: `npx vitest run src/editorial/points` → PASS.
- [ ] **Step 5: Commit** `feat(scenarios): exact final-week clinch combos, points races included`.

### Task 3: Cards in What it takes

**Files:**
- Modify: `src/editorial/issue/types.ts` (IssueRow)
- Modify: `src/editorial/issue/buildWeeklyIssue.ts:846-985` (`whatItTakesSection`, input type)
- Modify: `src/editorial/issue/loadIssue.ts` (pass `viewerTeamId`)
- Test: `src/editorial/issue/__tests__/weeklyIssue.test.ts:360-410`

**Interfaces:**
- Consumes: `finalWeekScenarios`, `Condition`, `ScenarioBlock` (Task 2); `ClinchResult.paths` (existing).
- Produces (types.ts):
  ```ts
  /** One piece of a condition line: plain words around a bold team name. */
  export interface ScenarioPart { before?: string; team?: string; after?: string }
  export interface ScenarioCard {
    heading: string                 // "Clinches a playoff spot with"
    blocks: { own: string; anyOf: ScenarioPart[][] }[]
    /** Set when no short combo exists: the line drawn instead of blocks. */
    fallback?: string
  }
  // on IssueRow:
  scenarios?: ScenarioCard[]
  ```
  `WeeklyIssueInput.viewerTeamId?: string`.

- [ ] **Step 1: Rewrite the What it takes tests** (replace "says the open races in plain sentences"):
  - `one row per open team, each with cards`: with `weeklyScores` giving the fixture's points, the rows' labels are exactly the teams with any open goal; team c's row has a card with heading `Clinches a playoff spot with` whose blocks include `{ own: 'Win', anyOf: [] }` and `{ own: 'Lose', anyOf: [[{ before: 'Stay ahead of ', team: 'Team d', after: ' in total points (lead: 20.00)' }]] }`.
  - `viewer first`: with `viewerTeamId: 'd'`, rows[0].label is `Team d (You)`.
  - `no lead without scores`: without `weeklyScores`, the same part's `after` is ` in total points` with no parenthesis.
  - `relegation heading`: with records e 4-8, f 4-8 and games e-a, f-b, c-d, e's row has a card headed `Stays up with`.
  - `earlier weeks use paths`: with two weeks left (fixture's schedule copied to weeks 13 and 14, `regularSeasonEndWeek: 14`), c's playoff card's first block is `{ own: 'Win either game', anyOf: [] }` (one win puts c at 8-6, past d and e, with at most a and b level or above).
  - `settled line kept`: support still contains `Team a and Team b are in.` and `Team f are relegated.`
- [ ] **Step 2:** `npx vitest run src/editorial/issue/__tests__/weeklyIssue.test.ts` → the new tests FAIL.
- [ ] **Step 3: Implement.**
  - Headings: `CARD_HEADING = { playoff: 'Clinches a playoff spot with', bye: 'Clinches a 1st-round bye with', promotion: 'Clinches promotion with', safety: 'Stays up with' }`.
  - Own labels: final week `win → 'Win'`, `loss → 'Lose'`. Earlier weeks, from `Path.wins` against games left: all → `Win both` / `Win out` (`Win` with one game), 1 of 2 → `Win either game`, 0 → `Any result`, else `Win N of M`; a path's `other` becomes one part, reusing `describePath`'s wording (`{ team, after: ' lose both' }`, `' drop one'`, …).
  - Condition parts: `loses` → `{ team, after: ' loss' }`; `ahead` with lead ≥ 0 → `{ before: 'Stay ahead of ', team, after: ' in total points (lead: 67.30)' }`; lead < 0 → `{ before: 'Pass ', team, after: ' in total points (behind: 12.40)' }`; no lead → `after: ' in total points'`.
  - Final week when `regularSeasonEndWeek - week === 1` and the week has 10 games or fewer; else paths.
  - An open goal with no blocks gets `fallback: 'Still alive, but it takes more than three other results.'`.
  - Row: `label` = name, plus ` (You)` for the viewer; `sub` = record (`recordText`); `note` = a one-line plain summary (present mode and the share card read `note`, not cards); `scenarios` = that team's cards in goal order promotion, bye, playoff, safety.
  - Headline: the first row's first card as a sentence: `"<Team> clinch a playoff spot with a win."` when its first block is a bare win, else `"<Team> can clinch a playoff spot this week."` (with `GOAL_VERB`). Lead row stays in `rows` (it is no longer dropped into the headline).
  - Support: the settled line, then `Every way the last week can go, checked.` (or `last N weeks`). Drop the "nothing here waits on points" clause in final-week mode.
  - Remove `MAX_TAKES`, `OPEN_LOW`, `OPEN_HIGH`, `MAX_PATHS_PER_LINE` uses from this section.
  - `loadIssue.ts`: `viewerTeamId: data.teams.find((t) => t.isMyTeam)?.id`.
  - `pointsFor` for scenarios comes from `input.weeklyScores` only (not `ruleTeams`' power fallback).
- [ ] **Step 4:** `npx vitest run src/editorial` → PASS. Scoped types: `npx vue-tsc --noEmit 2>&1 | grep -E "buildWeeklyIssue|scenarios|issue/types|loadIssue"` → no output.
- [ ] **Step 5: Commit** `feat(issue): What it takes as one card per team`.

### Task 4: Draw the cards

**Files:**
- Modify: `src/views/IssueView.vue:383-405` (template) and its `<style>`

**Interfaces:**
- Consumes: `IssueRow.scenarios: ScenarioCard[]` (Task 3).

- [ ] **Step 1: Template.** Inside `.issue-wire-copy`, after `row.note`: when `row.scenarios?.length`, render each card as `.issue-scn` with `.issue-scn-head` (uppercase, small icon optional), then per block a line `.issue-scn-own` reading `{{ own }}` and, when `anyOf` is non-empty, ` · Plus any one of these:`, then an `<ol class="issue-scn-list">` of combos, each combo's parts joined by ` · `, team names in `<strong>`. `fallback` replaces the blocks. Hide `row.note` when `row.scenarios` is set.
- [ ] **Step 2: Style.** Numbered circles on the list, muted text for `before`/`after`, the own label in the accent color, comfortable at 375px wide. Follow the existing `.issue-wire-*` tokens.
- [ ] **Step 3: Verify.** `npm run build` → `✓ built`. Then run the dev server and open League of Record's issue; check at 375px and desktop that every open team has a card, the viewer's team is first, and no line overflows. Screenshot both widths.
- [ ] **Step 4:** Full suite `npx vitest run` → all pass.
- [ ] **Step 5: Commit** `feat(issue): draw scenario cards`.
