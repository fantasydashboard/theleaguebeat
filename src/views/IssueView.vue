<template>
  <div class="issue">
    <!-- Live load banner — copied pattern from the Beat -->
    <LiveLoadError v-if="liveError" :message="liveError" :platform-label="platformLabel" />

    <!-- Unsupported-format gate (Phase 0). Routes h2h-points to the
         editorial panel instead of falling to fixture-derived
         content. The masthead doesn't appear because the issue
         spread doesn't have a story to tell yet. -->
    <UnsupportedFormatPanel
      v-if="unsupportedFormat"
      :format="unsupportedFormat"
      :league-name="unsupportedLeagueName ?? undefined"
      :platform="livePlatform ?? undefined"
    />

    <!-- Loading guard. In strict live mode we MUST wait for the
         adapter before rendering, otherwise the fixture team names
         leak into the real league's issue (the page silently
         falls back to `fixtureData` when `liveData` is null).
         Phase 1.6 — also wait for points-mode data so h2h-points
         leagues don't get stuck on the loading screen because
         `liveData` stays null on their path. -->
    <div
      v-else-if="isStrictLiveMode && !liveData && !livePointsData && !liveError"
      class="issue-loading"
      role="status"
      aria-live="polite"
    >
      <!-- 2px indeterminate progress bar at the very top of the
           page. Universal "something is happening" signal — the
           ambient void with one line of text used to read as
           broken. -->
      <div class="issue-loading-bar" aria-hidden="true">
        <span class="issue-loading-bar-fill"></span>
      </div>
      <div class="issue-loading-stage">
        <!-- Wobble, not a full rotation. The earlier two-face attempt
             relied on backface-visibility:hidden to hide the mirrored
             back side mid-rotation, but backface-visibility wasn't
             holding in all browser/Vue stacking-context combinations,
             so users kept seeing "BLT" reversed. The wobble approach
             swings the logo between -50° and +50° on the Y axis with
             a perspective parent — it reads as 3D motion ("the sign
             is alive") but the rotation NEVER crosses 90°, so the
             back is never revealed. TLB stays readable every frame. -->
        <div class="issue-loading-logo-shadow">
          <div class="issue-loading-logo" aria-hidden="true">
            <img src="/tlb-favicon.png" alt="" />
          </div>
        </div>
        <p class="issue-loading-title">{{ loadingTitle }}</p>
        <p class="issue-loading-sub">{{ loadingSubline }}</p>
      </div>
    </div>

    <!-- ─────────────────────────────────────────────────────────────
         POINTS-MODE SPREAD — Phase 1.6 graduates The Issue for
         h2h-points leagues. Smaller spread than category mode for
         Phase 1: masthead, cover (built from hero matchup), matchups
         section. Power Rankings + Departments land in later phases
         as their data shapes get points-aware.
    ────────────────────────────────────────────────────────────── -->
    <template v-else-if="livePointsData && livePointsEditorial">
      <header class="issue-masthead">
        <p class="issue-eyebrow">
          <span class="issue-eyebrow-bar" aria-hidden="true"></span>
          The League Beat
        </p>
        <h1 class="issue-title">
          Issue {{ pointsIssueNumber }}
          <!-- Before kickoff the issue is not "Week 1" — week one has
               not happened. Naming it Preseason is the honest label and
               it also tells a reader why there are no results in it.
               After that it names the week the issue COVERS, not the
               week the reader happens to be living in. -->
          <span class="issue-title-meta">
            · {{ pointsStageStarted ? `Week ${pointsIssueWeek}` : 'Preseason' }}
            · {{ livePointsData.currentSeason }}
          </span>
        </h1>
        <p class="issue-sub">
          <!-- "This week ... as it unfolds" is false before kickoff:
               nothing is unfolding. -->
          {{ pointsStageStarted
            ? `Week ${pointsIssueWeek} in ${strictLeagueRecord?.league_name ?? livePointsData.leagueName}, chronicled.`
            : `${strictLeagueRecord?.league_name ?? livePointsData.leagueName}, before a snap of it has been played.` }}
        </p>
      </header>

      <!-- Cover: a season arc (throne change / wild arc / dynasty) when
           one is detected, otherwise the matchup of the week. Reuses the
           cover-* classes for visual parity with category mode. -->
      <section
        v-if="pointsCover"
        class="cover"
        aria-labelledby="points-cover-headline"
      >
        <div class="cover-portrait" v-if="pointsCoverTeamResolved">
          <div
            class="cover-portrait-frame"
            :style="{ background: `linear-gradient(155deg, ${pointsCoverTeamResolved.avatarColor})` }"
          >
            <img
              v-if="pointsCoverTeamResolved.avatarUrl"
              :src="pointsCoverTeamResolved.avatarUrl"
              class="avatar-image"
              alt=""
            />
            <span v-else class="cover-portrait-initials">{{ pointsCoverTeamResolved.ownerInitials }}</span>
          </div>
        </div>

        <div class="cover-copy">
          <p class="cover-eyebrow">
            <span class="cover-eyebrow-bar" aria-hidden="true"></span>
            {{ pointsCover.eyebrow }}
          </p>
          <h2 class="cover-headline" id="points-cover-headline">
            {{ pointsCover.headline }}
          </h2>
          <p class="cover-body">{{ pointsCover.body }}</p>

          <ul v-if="pointsCover.statChips.length" class="cover-stats" role="list">
            <li
              v-for="(chip, i) in pointsCover.statChips"
              :key="`points-cover-stat-${i}`"
              class="cover-stat"
            >
              <span class="cover-stat-num">{{ chip.value }}</span>
              <span class="cover-stat-label">{{ chip.label }}</span>
            </li>
          </ul>
          <p v-else-if="pointsCover.subContext" class="cover-sub">{{ pointsCover.subContext }}</p>
        </div>
      </section>

      <!-- The Monday desk: live endgame, only while the week is
           split. Authenticated page only — the desk describes a
           moment, and every archived surface describes a week. -->
      <MondayDesk v-if="mondayDesk" :desk="mondayDesk" :league-id="routeLeagueId || undefined" />

      <!-- Share. Sleeper only: a public reader has none of the
           cookies the ESPN and Yahoo adapters need, so those links
           were already failing for everyone but the person who made
           them. Offering a button that produces a dead link is worse
           than offering none. -->
      <div v-if="canShare" class="issue-share">
        <button type="button" class="issue-share-btn" @click="shareIssue">
          {{ shareLabel }}
        </button>
        <span class="issue-share-hint">Anyone with the link can read it — no account needed.</span>
      </div>

      <!-- Present the WHOLE issue. The section buttons below are for
           one clip each; this is the league-call walkthrough. -->
      <div v-if="presentEnabled && issueBody.length && routeLeagueId" class="issue-present-all">
        <router-link
          :to="`/leagues/${routeLeagueId}/present/issue`"
          class="issue-present-btn issue-present-btn-lead"
        >▶ Present the issue</router-link>
      </div>

      <!-- Table of contents.
           Built from the assembled issue when there is one, so it
           cannot list a section the issue dropped or miss one it
           added. The hand-numbered list below is the fallback for the
           moment before the issue lands. -->
      <nav v-if="issueBody.length" class="issue-toc" aria-label="In this issue">
        <p class="issue-toc-label">In this issue</p>
        <ol class="issue-toc-list" role="list">
          <li v-for="(sec, i) in issueBody" :key="sec.id">
            <a :href="`#issue-${sec.id}`">
              {{ String(i + 1).padStart(2, '0') }} — {{ sec.eyebrow }}
            </a>
          </li>
          <li v-if="pointsSeasonStarted">
            <a href="#section-matchups">
              {{ String(issueBody.length + 1).padStart(2, '0') }} — Storylines
            </a>
          </li>
        </ol>
      </nav>
      <nav v-else-if="hasPointsPR" class="issue-toc" aria-label="In this issue">
        <p class="issue-toc-label">In this issue</p>
        <ol class="issue-toc-list" role="list">
          <li><a href="#points-section-power">01 — Power Rankings</a></li>
          <li v-if="pointsSeasonStarted"><a href="#section-matchups">02 — Storylines</a></li>
          <li v-if="showPointsDraft"><a href="#points-section-draft">Draft night</a></li>
          <li v-if="pointsQuickReads.length">
            <a href="#points-section-departments">{{ showPointsDraft ? '04' : '03' }} — Departments</a>
          </li>
        </ol>
      </nav>

      <!-- ─── THE ASSEMBLED ISSUE ──────────────────────────────────
           Sections from `buildPreseasonIssue`, which present mode
           renders from the SAME object. Loaded lazily: the projections
           behind it are ~3MB, fine on a deck route somebody chose to
           open and not fine blocking the page everyone lands on. Until
           it arrives the legacy sections below carry the page. -->
      <template v-if="issueBody.length">
        <section
          v-for="(sec, secIndex) in issueBody"
          :key="sec.id"
          :id="`issue-${sec.id}`"
          class="section issue-sec"
        >
          <!-- The cover already said this section's piece, so the
               headline and support do not run again. The EYEBROW
               stays: without it the lead section's rows arrived
               several hundred pixels below the cover with no label on
               them, and the table of contents pointed at a heading
               that was not there. -->
          <p v-if="isCoverSection(secIndex)" class="section-eyebrow issue-sec-resume">
            {{ sec.eyebrow }}
          </p>
          <div v-if="!isCoverSection(secIndex)" class="issue-sec-top">
            <!-- Identity marks, deliberately a fraction of the cover
                 portrait. A page where every section shouts at cover
                 volume is a page with no hierarchy. -->
            <div v-if="sec.visual?.logos.length" class="issue-sec-art">
              <span
                v-for="(l, i) in sec.visual.logos"
                :key="l.teamId"
                class="issue-sec-logo"
                :class="{ 'is-second': i > 0 }"
                :style="{ background: l.color ? `linear-gradient(135deg, ${l.color})` : undefined }"
              >
                <img v-if="l.url" :src="l.url" class="avatar-image" alt="" />
                <span v-else>{{ l.initials }}</span>
              </span>
            </div>
            <header class="section-head issue-sec-copy">
              <div class="issue-sec-bar">
                <p class="section-eyebrow">{{ sec.eyebrow }}</p>
                <!-- The control sits with its subject. Three buttons in
                     a row under the draft meant "Present the board" was
                     attached to a story about the draft. The section
                     supplies the noun, so the label is just "Present" —
                     "Present the draft" inside a header that already
                     says The draft is the word twice. -->
                <!-- A section earns a button either by having its own
                     sequence to walk (isPresentable) or by naming a
                     purpose-built deck it introduces. The draft is the
                     second kind: one statement here, ten cards in
                     present mode. -->
                <span
                  v-if="presentEnabled && routeLeagueId && (sec.deckId || isPresentable(sec))"
                  class="issue-sec-present"
                >
                  <router-link
                    :to="`/leagues/${routeLeagueId}/present/${sec.deckId ?? sec.id}`"
                    class="issue-present-btn"
                    :title="`Present ${sec.eyebrow.toLowerCase()}`"
                  >▶ Present</router-link>
                </span>

                <!-- Always on, unlike Present. Present serves the one
                     person making a video; this serves everybody who
                     wants to put the week in front of their league. -->
                <button
                  v-if="routeLeagueId && isShareable(sec)"
                  type="button"
                  class="issue-share-btn"
                  :disabled="sharingId === sec.id"
                  :title="`Share ${sec.eyebrow.toLowerCase()} as an image`"
                  @click="shareSection(sec)"
                >{{ imageLabel(sec.id) }}</button>
              </div>
              <h2 class="section-headline">{{ sec.headline }}</h2>
              <p v-if="sec.support" class="section-lede">{{ sec.support }}</p>
            </header>
          </div>

          <ul v-if="sec.chips?.length" class="cover-stats" role="list">
            <li v-for="c in sec.chips" :key="c.label" class="cover-stat">
              <span class="cover-stat-num">{{ c.value }}</span>
              <span class="cover-stat-label">{{ c.label }}</span>
            </li>
          </ul>

          <ol v-if="sec.cards?.length" class="standings" role="list">
            <li v-for="card in sec.cards" :key="card.teamId" class="standings-row">
              <span class="standings-rank">{{ card.rank }}</span>
              <span
                class="standings-avatar"
                :style="{ background: card.logoColor ? `linear-gradient(135deg, ${card.logoColor})` : undefined }"
              >
                <img v-if="card.logoUrl" :src="card.logoUrl" class="avatar-image" alt="" />
                <span v-else>{{ card.logoInitials }}</span>
              </span>
              <span class="standings-name">
                {{ card.teamName }}
                <!-- Movement was computed on every card and never
                     drawn. A board with no arrows is a list. -->
                <span
                  v-if="card.movement"
                  class="standings-move"
                  :class="card.movement.places > 0 ? 'is-up' : 'is-down'"
                  :title="card.movement.label"
                >{{ card.movement.places > 0 ? '▲' : '▼' }}{{ Math.abs(card.movement.places) }}</span>
                <small v-if="card.notes?.length" style="display:block;opacity:.62;font-weight:400">
                  {{ card.notes[0] }}
                </small>
              </span>
              <span class="standings-record">{{ card.statValue }}</span>
            </li>
          </ol>

          <!-- Its own row class. Reusing `standings` here truncated
               every name to "Mic…" and clipped owners to "The Ama" —
               that grid is built for a rank, a crest and a record, not
               for a player, a team and a bid. -->
          <ol v-else-if="sec.rows?.length" class="issue-wire" role="list">
            <template v-for="(row, i) in sec.rows" :key="`${row.label}-${i}`">
            <!-- A division (or any group) heads its own rows, printed once. -->
            <li
              v-if="row.group && row.group !== sec.rows[i - 1]?.group"
              class="issue-wire-group"
              role="presentation"
            >{{ row.group }}</li>
            <li
              class="issue-wire-row"
              :class="[
                { 'issue-versus': !!row.progress?.against },
                row.zone ? `zone-${row.zone}` : '',
              ]"
            >
              <!-- A comparison gets BOTH sides in one grid, with a fixed
                   name column so the bar tracks start and end on the
                   same x. Nested inside the copy column the rival's
                   track was narrower, and two equal figures drew two
                   unequal bars — the exact thing a comparison exists to
                   disprove. -->
              <template v-if="row.progress?.against">
                <div class="issue-versus-side">
                  <span
                    class="issue-wire-logo"
                    :style="{ background: row.logoColor ? `linear-gradient(135deg, ${row.logoColor})` : undefined }"
                  >
                    <img v-if="row.logoUrl" :src="row.logoUrl" class="avatar-image" alt="" />
                    <span v-else>{{ row.logoInitials }}</span>
                  </span>
                  <span class="issue-versus-name">{{ row.label }}</span>
                  <span class="issue-chase">
                    <span
                      class="issue-chase-fill"
                      :style="{ width: `${(row.progress.value / Math.max(row.progress.value, row.progress.against.value)) * 100}%` }"
                    ></span>
                  </span>
                  <span class="issue-versus-value">{{ row.progress.value }}</span>
                </div>
                <div class="issue-versus-side">
                  <span
                    class="issue-wire-logo"
                    :style="{ background: row.progress.against.logoColor ? `linear-gradient(135deg, ${row.progress.against.logoColor})` : undefined }"
                  >
                    <img v-if="row.progress.against.logoUrl" :src="row.progress.against.logoUrl" class="avatar-image" alt="" />
                    <span v-else>{{ row.progress.against.logoInitials }}</span>
                  </span>
                  <span class="issue-versus-name">{{ row.progress.against.name }}</span>
                  <span class="issue-chase">
                    <span
                      class="issue-chase-fill"
                      :style="{ width: `${(row.progress.against.value / Math.max(row.progress.value, row.progress.against.value)) * 100}%` }"
                    ></span>
                  </span>
                  <span class="issue-versus-value">{{ row.progress.against.value }}</span>
                </div>
                <p v-if="row.sub" class="issue-versus-sub">{{ row.sub }}</p>
              </template>

              <template v-else>
                <span
                  v-if="row.logoUrl || row.logoColor"
                  class="issue-wire-logo"
                  :style="{ background: row.logoColor ? `linear-gradient(135deg, ${row.logoColor})` : undefined }"
                >
                  <img v-if="row.logoUrl" :src="row.logoUrl" class="avatar-image" alt="" />
                  <span v-else>{{ row.logoInitials }}</span>
                </span>
                <span class="issue-wire-copy">
                  <!-- Identity first and smallest: it labels the row,
                       it is not the point of it. -->
                  <span v-if="row.sub" class="issue-wire-who">{{ row.sub }}</span>
                  <span class="issue-wire-name">{{ row.label }}</span>
                  <!-- A chase, drawn. "14 from 8,000" is arithmetic; a
                       bar is the same fact felt on sight.

                       The bar measures ONE thing: distance to the
                       number at the end of the row. Nothing else sits
                       on this line — a crest parked between the track
                       and the target read as though the bar were
                       measuring the gap to that team instead. -->
                  <span v-if="row.progress" class="issue-chase">
                    <span
                      class="issue-chase-fill"
                      :class="{ 'is-held': row.progress.held }"
                      :style="{ width: `${Math.min(100, (row.progress.value / row.progress.target) * 100)}%` }"
                    ></span>
                  </span>
                  <span v-if="row.note && !row.scenarios?.length" class="issue-wire-note">{{ row.note }}</span>
                  <ScenarioCards v-if="row.scenarios?.length" :cards="row.scenarios" />
                </span>
                <span v-if="row.value" class="issue-wire-value">{{ row.value }}</span>
                <!-- The team one rung up, AFTER the target — a separate
                     fact on a separate scale, so it sits past the
                     number rather than inside the bar's line. -->
                <span v-if="row.progress?.neighbour" class="issue-ahead">
                  <span
                    class="issue-ahead-logo"
                    :style="{ background: row.progress.neighbour.logoColor ? `linear-gradient(135deg, ${row.progress.neighbour.logoColor})` : undefined }"
                    :title="row.progress.neighbour.name"
                  >
                    <img
                      v-if="row.progress.neighbour.logoUrl"
                      :src="row.progress.neighbour.logoUrl"
                      class="avatar-image"
                      alt=""
                    />
                    <span v-else>{{ row.progress.neighbour.logoInitials }}</span>
                  </span>
                  <span
                    class="issue-ahead-gap"
                    :class="{ 'is-clear': row.progress.neighbour.leader }"
                  >{{ row.progress.neighbour.leader ? '+' : '−'
                    }}{{ row.progress.neighbour.gap.toLocaleString() }}</span>
                </span>
              </template>
            </li>
            </template>
          </ol>

          <!-- AFTER the cards/rows chain, never between the two. Sitting
               in the middle re-pointed `v-else-if="sec.rows"` at this
               component's own v-if, so a section with rows that earned a
               hand-off rendered the promo INSTEAD of its content. It was
               invisible only because no hand-off could fire yet — the
               first one to land would have deleted the wire. -->
          <UfdHandoff
            v-if="handoffFor(sec.id)"
            :handoff="handoffFor(sec.id)!"
          />
        </section>
      </template>

      <!-- ─── 01 — POWER RANKINGS ──────────────────────────────────
           The ladder from points records (a "win" is the higher weekly
           score), with the cellar callout. All record / wins language,
           never "cats". -->
      <section v-if="hasPointsPR" id="points-section-power" class="section" aria-labelledby="points-power-heading">
        <header class="section-head">
          <p class="section-eyebrow">01 — Power Rankings</p>
          <h2 class="section-headline" id="points-power-heading">
            {{ pointsStandingsSorted.length }} teams. One ladder.
          </h2>
          <p v-if="pointsPrLede" class="section-lede">{{ pointsPrLede }}</p>
          <p class="section-sub">Ranked by record (win percentage). Points-for breaks ties.</p>
        </header>

        <ol class="standings" role="list">
          <li
            v-for="(s, idx) in pointsStandingsSorted"
            :key="s.teamId"
            class="standings-row"
            :class="{ 'standings-row-leader': idx === 0 }"
          >
            <span class="standings-rank">{{ s.rank }}</span>
            <span
              class="standings-avatar"
              :style="{ background: `linear-gradient(135deg, ${pointsTeamLookup(s.teamId).avatarColor})` }"
            >
              <img v-if="pointsTeamLookup(s.teamId).avatarUrl" :src="pointsTeamLookup(s.teamId).avatarUrl" class="avatar-image" alt="" />
              <span v-else>{{ pointsTeamLookup(s.teamId).ownerInitials }}</span>
            </span>
            <span class="standings-name">{{ pointsTeamLookup(s.teamId).name }}</span>
            <span class="standings-record">{{ s.catWins }}-{{ s.catLosses }}{{ s.catTies > 0 ? `-${s.catTies}` : '' }}</span>
            <span
              class="standings-streak"
              :data-tone="s.streak.type === 'W' ? 'win' : s.streak.type === 'L' ? 'loss' : 'neutral'"
            >{{ s.streak.type !== 'T' ? `${s.streak.type}${s.streak.length}` : '—' }}</span>
          </li>
        </ol>

        <aside
          v-if="pointsCellarTeam && pointsCellarStanding"
          class="cellar-callout"
          aria-label="Cellar watch"
        >
          <span class="cellar-eyebrow">The cellar</span>
          <div class="cellar-body">
            <div
              class="cellar-avatar"
              :style="{ background: `linear-gradient(135deg, ${pointsCellarTeam.avatarColor})` }"
            >
              <img v-if="pointsCellarTeam.avatarUrl" :src="pointsCellarTeam.avatarUrl" class="avatar-image" alt="" />
              <span v-else>{{ pointsCellarTeam.ownerInitials }}</span>
            </div>
            <div class="cellar-text">
              <p class="cellar-caption">
                <strong>{{ pointsCellarTeam.name }}</strong> sits at the bottom.
                <span v-if="pointsCellarStanding.streak.type === 'L' && pointsCellarStanding.streak.length >= 3">
                  {{ pointsCellarStanding.streak.length }} weeks deep in the cold.
                </span>
              </p>
              <ul class="cellar-meta" role="list">
                <li><span class="cellar-meta-num">{{ pointsCellarStanding.streak.type !== 'T' ? `${pointsCellarStanding.streak.type}${pointsCellarStanding.streak.length}` : '—' }}</span><span class="cellar-meta-lbl">streak</span></li>
                <li><span class="cellar-meta-num">{{ pointsCellarStanding.catWins }}-{{ pointsCellarStanding.catLosses }}{{ pointsCellarStanding.catTies > 0 ? `-${pointsCellarStanding.catTies}` : '' }}</span><span class="cellar-meta-lbl">record</span></li>
              </ul>
            </div>
          </div>
        </aside>
      </section>

      <!-- ─── 02 — MATCHUPS ────────────────────────────────────────
           Hidden before kickoff. Five cards reading 0.0 – 0.0 with
           "Kickoff hasn't happened yet" underneath each is not a story;
           it is the absence of one, printed five times. -->
      <section
        v-if="pointsSeasonStarted"
        id="section-matchups"
        class="section"
        aria-labelledby="points-matchups-heading"
      >
        <header class="section-head">
          <div class="issue-sec-bar">
            <p class="section-eyebrow">{{ hasPointsPR ? '02 — Storylines' : 'Storylines' }}</p>
            <!-- The ONE deck built live rather than from the issue.
                 By Monday night the issue is hours old and these
                 numbers are minutes old, so presenting the frozen
                 version would read out scores that have moved. -->
            <span v-if="presentEnabled && routeLeagueId && hasLiveDeck" class="issue-sec-present">
              <router-link
                :to="`/leagues/${routeLeagueId}/present/live`"
                class="issue-present-btn"
                title="Present what each team still needs"
              >▶ Present</router-link>
            </span>
          </div>
          <h2 class="section-headline" id="points-matchups-heading">
            {{ (livePointsData.currentWeekMatchups ?? []).length }} matchups.
            {{ pointsSeasonStarted ? `Week ${livePointsData.currentWeek}.` : 'Week one is the opener.' }}
          </h2>
          <p class="section-lede">{{ livePointsEditorial.subHeadline }}</p>
        </header>

        <UfdHandoff
          v-if="handoffFor('live-matchups')"
          :handoff="handoffFor('live-matchups')!"
        />

        <ol class="points-matchups" role="list">
          <li
            v-for="m in livePointsData.currentWeekMatchups ?? []"
            :key="m.id"
            class="points-matchup"
            :data-status="m.status"
          >
            <div class="points-matchup-eyebrow">
              <span class="points-matchup-eyebrow-text">{{
                m.id === heroMatchupId ? 'Match of the week' : pointsLine(m.id).eyebrow
              }}</span>
            </div>
            <div class="points-matchup-row">
              <div class="points-matchup-side points-matchup-home">
                <div class="points-matchup-avatar" :style="{ background: `linear-gradient(135deg, ${pointsTeamLookup(m.homeTeamId).avatarColor})` }">
                  <img v-if="pointsTeamLookup(m.homeTeamId).avatarUrl" :src="pointsTeamLookup(m.homeTeamId).avatarUrl" alt="" />
                  <span v-else>{{ pointsTeamLookup(m.homeTeamId).ownerInitials }}</span>
                </div>
                <div class="points-matchup-id">
                  <p class="points-matchup-name">{{ pointsTeamLookup(m.homeTeamId).name }}</p>
                  <p v-if="m.status !== 'upcoming'" class="points-matchup-score">{{ m.homePoints.toFixed(1) }}</p>
                  <p v-else class="points-matchup-seed">{{ matchupSeed(m.homeTeamId) }}</p>
                </div>
              </div>
              <span class="points-matchup-vs" aria-hidden="true">vs</span>
              <div class="points-matchup-side points-matchup-away">
                <div class="points-matchup-id points-matchup-id-away">
                  <p class="points-matchup-name">{{ pointsTeamLookup(m.awayTeamId).name }}</p>
                  <p v-if="m.status !== 'upcoming'" class="points-matchup-score">{{ m.awayPoints.toFixed(1) }}</p>
                  <p v-else class="points-matchup-seed">{{ matchupSeed(m.awayTeamId) }}</p>
                </div>
                <div class="points-matchup-avatar" :style="{ background: `linear-gradient(135deg, ${pointsTeamLookup(m.awayTeamId).avatarColor})` }">
                  <img v-if="pointsTeamLookup(m.awayTeamId).avatarUrl" :src="pointsTeamLookup(m.awayTeamId).avatarUrl" alt="" />
                  <span v-else>{{ pointsTeamLookup(m.awayTeamId).ownerInitials }}</span>
                </div>
              </div>
            </div>
            <!-- The storylines, when the game has any. The old line
                 read "X vs. Y. Kickoff hasn't happened yet." on every
                 card — the absence of a story, set as one. Where there
                 is nothing to say the card now says nothing. -->
            <ul v-if="matchupStories.get(m.id)?.length" class="points-matchup-stories">
              <li v-for="(line, li) in matchupStories.get(m.id)" :key="li">{{ line }}</li>
            </ul>
            <p v-else-if="pointsLine(m.id).status && m.status !== 'upcoming'" class="points-matchup-status">
              {{ pointsLine(m.id).status }}
            </p>
          </li>
        </ol>
      </section>

      <!-- ─── 03 — DEPARTMENTS ─────────────────────────────────────
           Quick reads derived from standings + rank history. -->
      <!-- The draft.
           Between a draft and kickoff this is the only thing that has
           actually happened, and it is when most people first look. It
           lives here rather than in the category branch below because
           points leagues render this template and never that one —
           which is why a football league showed nothing about its own
           draft despite the picks being loaded. -->
      <section
        v-if="showPointsDraft"
        id="points-section-draft"
        class="section"
        aria-labelledby="points-draft-heading"
      >
        <header class="section-head">
          <div class="issue-sec-bar">
            <p class="section-eyebrow">Draft night</p>
            <!-- The draft deck had no button at all: the page linked to
                 the issue, its sections and the live deck, and nothing
                 pointed at /present/draft. It was reachable only by
                 typing the URL. -->
            <span v-if="presentEnabled && routeLeagueId" class="issue-sec-present">
              <router-link
                :to="`/leagues/${routeLeagueId}/present/draft`"
                class="issue-present-btn"
                title="Present the draft grades"
              >▶ Present</router-link>
            </span>
          </div>
          <h2 class="section-headline" id="points-draft-heading">{{ draftHeadline }}</h2>
          <p class="section-sub">{{ draftBody }}</p>
        </header>

        <ul v-if="draftFacts" class="points-draft-facts" role="list">
          <li v-for="f in pointsDraftFacts" :key="f.label" class="points-draft-fact">
            <span class="points-draft-fact-label">{{ f.label }}</span>
            <span class="points-draft-fact-value">{{ f.value }}</span>
          </li>
        </ul>

        <!-- The three "Present the ..." buttons that used to sit here
             are gone. They were attached to the DRAFT section while
             presenting the board and the wire, and each section now
             carries its own control. What remains is the link to the
             full draft board, which is a deeper view rather than a
             presentation. -->
        <div v-if="routeLeagueId" class="points-draft-actions">
          <router-link
            :to="`/leagues/${routeLeagueId}/draft`"
            class="points-draft-link"
          >
            See the full board
          </router-link>
        </div>
      </section>

      <section
        v-if="pointsQuickReads.length"
        id="points-section-departments"
        class="section"
        aria-labelledby="points-departments-heading"
      >
        <header class="section-head">
          <p class="section-eyebrow">{{ showPointsDraft ? '04' : '03' }} — Departments</p>
          <h2 class="section-headline" id="points-departments-heading">Quick reads.</h2>
        </header>
        <div class="departments-grid" role="list">
          <article
            v-for="card in pointsQuickReads"
            :key="card.key"
            class="department-card"
            role="listitem"
          >
            <p class="department-label">{{ card.label }}</p>
            <p class="department-value">{{ card.value }}</p>
          </article>
        </div>
      </section>

      <footer class="issue-footer">
        <p class="issue-footer-end">End of Issue {{ livePointsData.currentWeek }}</p>
        <p class="issue-footer-tagline">Your league story, chronicled.</p>
      </footer>
    </template>

    <template v-else>
    <!-- Issue masthead. "Published Monday" frames this as a frozen
         artifact, not a live dashboard. The Beat tab is where live
         updates live; the Issue is the published recap. -->
    <header class="issue-masthead">
      <h1 class="issue-title">
        Issue {{ issueNumber }}
        <span class="issue-title-meta">· Week {{ issueWeek }} · {{ data.currentSeason }}</span>
      </h1>
      <!-- The title above already establishes Week N · Year; the sub
           focuses on cadence and league identity. Previously this
           repeated "Week N" within ~50px of the same word in the
           title, which read as auto-generated. -->
      <p class="issue-sub">
        Published Monday morning. The recap of the week in
        {{ leagueName }}, chronicled.
      </p>
    </header>

    <!-- ─── THE COVER ──────────────────────────────────────────────
         Single hero: one declarative narrative for the week. Reuses
         the LADDER hero from the existing PR pipeline as the cover
         story for V0. In V1, a wider cover-story detector will
         choose from a richer candidate set (throne / wild arc /
         cellar lock / final-week race), but the existing margin-aware
         hero is the right starting point.
    ──────────────────────────────────────────────────────────────── -->
    <section v-if="livePR.hero" class="cover" :aria-labelledby="`cover-headline`">
      <div class="cover-portrait" v-if="coverTeam">
        <div
          class="cover-portrait-frame"
          :style="{ background: `linear-gradient(155deg, ${coverTeam.avatarColor})` }"
        >
          <img
            v-if="coverTeam.avatarUrl"
            :src="coverTeam.avatarUrl"
            class="avatar-image"
            alt=""
          />
          <span v-else class="cover-portrait-initials">{{ coverTeam.ownerInitials }}</span>
        </div>
      </div>

      <div class="cover-copy">
        <p class="cover-eyebrow">
          <span class="cover-eyebrow-bar" aria-hidden="true"></span>
          {{ livePR.hero.eyebrow }}
        </p>
        <h2 class="cover-headline" id="cover-headline">{{ livePR.hero.headline }}</h2>
        <p class="cover-body">{{ livePR.hero.body }}</p>

        <ul class="cover-stats" role="list">
          <li
            v-for="(chip, i) in livePR.hero.statChips"
            :key="`cover-stat-${i}`"
            class="cover-stat"
          >
            <span class="cover-stat-num">{{ chip.value }}</span>
            <span class="cover-stat-label">{{ chip.label }}</span>
          </li>
        </ul>
      </div>
    </section>

    <!-- ─── TABLE OF CONTENTS ────────────────────────────────────── -->
    <nav class="issue-toc" aria-label="In this issue">
      <p class="issue-toc-label">In this issue</p>
      <ol class="issue-toc-list" role="list">
        <li><a href="#section-power">01 — Power Rankings</a></li>
        <li><a href="#section-matchups">02 — Matchups</a></li>
        <li v-if="showDraftSection"><a href="#section-draft">03 — Draft</a></li>
        <li><a href="#section-departments">{{ departmentsSectionNumber }} — Departments</a></li>
        <!-- The draft BOARD stays reachable all season even once the
             early-season section has stopped running. The board is
             archival — in a keeper or dynasty league it is referenced
             all year — and before this it was routable but unlinked,
             so a completed draft looked like it had never happened. -->
        <li v-if="hasDraftData && !showDraftSection">
          <router-link :to="`/leagues/${routeLeagueId}/draft`">The draft board</router-link>
        </li>
      </ol>
    </nav>

    <!-- ─── 01 — POWER RANKINGS ──────────────────────────────────── -->
    <section id="section-power" class="section" aria-labelledby="section-power-heading">
      <header class="section-head">
        <p class="section-eyebrow">01 — Power Rankings</p>
        <h2 class="section-headline" id="section-power-heading">
          {{ data.teams.length }} teams. One ladder.
        </h2>
        <p v-if="prCommentary" class="section-lede">
          {{ prCommentary }}
        </p>
        <p class="section-sub">
          Ranked by official standings (win percentage). Cat record shown
          for context. The chart, the head-to-head matrix, and the full
          sort-and-filter board live in
          <a href="https://ultimatefantasydashboard.com" target="_blank" rel="noopener">Ultimate Fantasy Dashboard</a>.
        </p>
      </header>

      <ol class="standings" role="list" aria-label="Final standings of Week ${issueWeek}">
        <li
          v-for="(s, idx) in sortedStandings"
          :key="s.teamId"
          class="standings-row"
          :class="{ 'standings-row-leader': idx === 0 }"
        >
          <span class="standings-rank">{{ s.rank }}</span>
          <span
            class="standings-avatar"
            :style="{ background: `linear-gradient(135deg, ${lookupTeam(s.teamId).avatarColor})` }"
          >
            <img
              v-if="lookupTeam(s.teamId).avatarUrl"
              :src="lookupTeam(s.teamId).avatarUrl"
              class="avatar-image"
              alt=""
            />
            <span v-else>{{ lookupTeam(s.teamId).ownerInitials }}</span>
          </span>
          <span class="standings-name">{{ stripEmoji(lookupTeam(s.teamId).name) }}</span>
          <span class="standings-record">{{ s.catWins }}-{{ s.catLosses }}{{ s.catTies > 0 ? `-${s.catTies}` : '' }}</span>
          <span
            class="standings-streak"
            :data-tone="s.streak.type === 'W' ? 'win' : s.streak.type === 'L' ? 'loss' : 'neutral'"
          >{{ s.streak.type !== 'T' ? `${s.streak.type}${s.streak.length}` : '—' }}</span>
        </li>
      </ol>

      <!-- Cellar callout — tightened to match the editorial weight of
           the content (single editorial line + a thin meta strip). -->
      <aside
        v-if="cellarTeam && cellarStanding"
        class="cellar-callout"
        aria-label="Cellar watch"
      >
        <span class="cellar-eyebrow">The cellar</span>
        <div class="cellar-body">
          <div
            class="cellar-avatar"
            :style="{ background: `linear-gradient(135deg, ${cellarTeam.avatarColor})` }"
          >
            <img v-if="cellarTeam.avatarUrl" :src="cellarTeam.avatarUrl" class="avatar-image" alt="" />
            <span v-else>{{ cellarTeam.ownerInitials }}</span>
          </div>
          <div class="cellar-text">
            <p class="cellar-caption">
              <strong>{{ stripEmoji(cellarTeam.name) }}</strong>
              <!-- "owns nothing" is unrecoverable for synthesized
                   issues — phrase it as plain bottom-of-the-ladder
                   instead so we don't claim per-cat data we don't
                   have. -->
              {{ data.synthesized
                ? 'sits at the bottom'
                : (cellarStanding.ownsCount === 0 ? 'owns nothing' : 'sits at the bottom') }}.
              <span v-if="cellarStanding.streak.type === 'L' && cellarStanding.streak.length >= 4">
                {{ cellarStanding.streak.length }} weeks deep in the cold.
              </span>
              <span v-else-if="!data.synthesized && cellarStanding.bleedingCount >= 5">
                Trailing in {{ cellarStanding.bleedingCount }} categories.
              </span>
              <span v-if="cellarStakes" class="cellar-caption-stakes">
                {{ cellarStakes }}
              </span>
            </p>
            <ul class="cellar-meta" role="list">
              <li><span class="cellar-meta-num">{{ cellarStanding.streak.type !== 'T' ? `${cellarStanding.streak.type}${cellarStanding.streak.length}` : '—' }}</span><span class="cellar-meta-lbl">streak</span></li>
              <!-- Per-cat ownership chips hidden on synthesized
                   issues — those numbers aren't reconstructable
                   from match history. -->
              <template v-if="!data.synthesized">
                <li><span class="cellar-meta-num">{{ cellarStanding.ownsCount }}</span><span class="cellar-meta-lbl">owns</span></li>
                <li><span class="cellar-meta-num">{{ cellarStanding.bleedingCount }}</span><span class="cellar-meta-lbl">trailing</span></li>
              </template>
            </ul>
          </div>
        </div>
      </aside>
    </section>

    <!-- ─── 02 — MATCHUPS ────────────────────────────────────────
         "Game of the week" feature spread. Picks the most decisive
         result from the just-finished week (highest cat-margin) as
         the marquee. Smaller capsules for the rest of the league
         underneath. Full sortable view lives in /matchups.
    ──────────────────────────────────────────────────────────────── -->
    <section
      v-if="gameOfTheWeek"
      id="section-matchups"
      class="section"
      aria-labelledby="section-matchups-heading"
    >
      <header class="section-head">
        <p class="section-eyebrow">02 — Matchups</p>
        <h2 class="section-headline" id="section-matchups-heading">Game of the week.</h2>
      </header>

      <article class="game" :aria-label="`Featured matchup: ${stripEmoji(lookupTeam(gameOfTheWeek.winnerId).name)} over ${stripEmoji(lookupTeam(gameOfTheWeek.loserId).name)}`">
        <div class="game-teams">
          <div class="game-team game-team-winner">
            <div
              class="game-team-avatar"
              :style="{ background: `linear-gradient(135deg, ${lookupTeam(gameOfTheWeek.winnerId).avatarColor})` }"
            >
              <img v-if="lookupTeam(gameOfTheWeek.winnerId).avatarUrl" :src="lookupTeam(gameOfTheWeek.winnerId).avatarUrl" class="avatar-image" alt="" />
              <span v-else>{{ lookupTeam(gameOfTheWeek.winnerId).ownerInitials }}</span>
            </div>
            <div class="game-team-text">
              <p class="game-team-name">{{ stripEmoji(lookupTeam(gameOfTheWeek.winnerId).name) }}</p>
              <p class="game-team-record">Winner · {{ gameOfTheWeek.winnerCats }} {{ gameOfTheWeek.winnerCats === 1 ? 'cat' : 'cats' }}</p>
            </div>
          </div>
          <span class="game-vs" aria-hidden="true">vs</span>
          <div class="game-team game-team-loser">
            <div
              class="game-team-avatar"
              :style="{ background: `linear-gradient(135deg, ${lookupTeam(gameOfTheWeek.loserId).avatarColor})` }"
            >
              <img v-if="lookupTeam(gameOfTheWeek.loserId).avatarUrl" :src="lookupTeam(gameOfTheWeek.loserId).avatarUrl" class="avatar-image" alt="" />
              <span v-else>{{ lookupTeam(gameOfTheWeek.loserId).ownerInitials }}</span>
            </div>
            <div class="game-team-text">
              <p class="game-team-name">{{ stripEmoji(lookupTeam(gameOfTheWeek.loserId).name) }}</p>
              <p class="game-team-record">{{ gameOfTheWeek.loserCats }} {{ gameOfTheWeek.loserCats === 1 ? 'cat' : 'cats' }}</p>
            </div>
          </div>
        </div>
        <p class="game-summary">{{ gameOfTheWeek.summary }}</p>
      </article>

      <aside v-if="aroundTheLeague.length > 0" class="around" aria-label="Around the league">
        <p class="around-label">Around the league</p>
        <ul class="around-list" role="list">
          <li v-for="cap in aroundTheLeague" :key="cap.id" class="around-item">
            <span class="around-score">{{ cap.winnerCats }}-{{ cap.loserCats }}</span>
            <span class="around-text">
              <strong>{{ stripEmoji(lookupTeam(cap.winnerId).name) }}</strong>
              over {{ stripEmoji(lookupTeam(cap.loserId).name) }}
            </span>
          </li>
        </ul>
        <div v-if="closestCall" class="close-call" role="note">
          <p class="close-call-label">Closest call</p>
          <p class="close-call-body">
            <strong>{{ stripEmoji(lookupTeam(closestCall.winnerId).name) }}</strong>
            over {{ stripEmoji(lookupTeam(closestCall.loserId).name) }},
            {{ closestCall.winnerCats }}-{{ closestCall.loserCats }}.
            <span class="close-call-tag">{{
              closestCall.winnerCats - closestCall.loserCats === 1
                ? 'Decided by one cat.'
                : 'Split the categories down the middle.'
            }}</span>
          </p>
        </div>
        <p class="around-link-line">
          <router-link :to="`/leagues/${routeLeagueId}/matchups`">
            Open the full matchups view →
          </router-link>
        </p>
      </aside>
    </section>

    <!-- ─── 03 — DRAFT (week-aware) ──────────────────────────────
         Early weeks: prominent. Mid-season: compact retrospective.
         Late season: hidden. Player-level retrospective ("how the
         picks have aged") requires per-player performance data — see
         docs/player-events-scope.md for that spike. For V0 this
         section orients the reader and hands off to the full draft
         board.
    ──────────────────────────────────────────────────────────────── -->
    <section
      v-if="showDraftSection"
      id="section-draft"
      class="section"
      aria-labelledby="section-draft-heading"
    >
      <header class="section-head">
        <p class="section-eyebrow">{{ draftSectionNumber }} — Draft</p>
        <h2 class="section-headline" id="section-draft-heading">
          {{ draftHeadline }}
        </h2>
        <p class="section-sub">
          {{ draftBody }}
          <router-link :to="`/leagues/${routeLeagueId}/draft`">
            {{ draftLinkLabel }} →
          </router-link>
        </p>
      </header>
    </section>

    <!-- ─── DEPARTMENTS (renumbered when Draft is shown) ───────── -->
    <section
      v-if="displayedDepartmentCards.length"
      id="section-departments"
      class="section"
      aria-labelledby="section-departments-heading"
    >
      <header class="section-head">
        <p class="section-eyebrow">{{ departmentsSectionNumber }} — Departments</p>
        <h2 class="section-headline" id="section-departments-heading">Quick reads.</h2>
      </header>
      <div class="departments-grid" role="list">
        <article
          v-for="pill in displayedDepartmentCards"
          :key="pill.key"
          class="department-card"
          role="listitem"
        >
          <p class="department-label">{{ pill.label }}</p>
          <p class="department-value">{{ pill.value }}</p>
        </article>
      </div>
    </section>

    <!-- ─── CHRONICLES TEASE — multi-season cross-link ─────────── -->
    <aside v-if="showChroniclesTease && chroniclesTease" class="chronicles-tease" aria-label="This week in league history">
      <p class="chronicles-tease-eyebrow">This week, in the league's history</p>
      <p class="chronicles-tease-body">{{ chroniclesTease }}</p>
      <router-link :to="`/leagues/${routeLeagueId}/history`" class="chronicles-tease-link">
        Read more in Chronicles →
      </router-link>
    </aside>

    <!-- ─── FOOTER — end of issue ───────────────────────────────── -->
    <footer class="issue-footer">
      <p class="issue-footer-end">End of Issue {{ displayedIssueNumber }}</p>
      <p class="issue-footer-tagline">
        The League Beat · Your league story, chronicled.
      </p>
      <p v-if="data.synthesized" class="issue-footer-reconstructed">
        Reconstructed from platform data.
        Per-cat ownership numbers and live transactions aren't included.
      </p>
      <!-- Archive nav. Each prev/next link points at a real frozen
           snapshot stored in `league_issues`. Earliest-issue prev
           is rendered as a non-link disabled chip; latest-issue
           next is hidden entirely (the "Latest ▶" treatment used
           to read as recursive). -->
      <nav
        v-if="routeLeagueId"
        class="issue-footer-archive"
        aria-label="Issue archive navigation"
      >
        <router-link
          v-if="hasPrevIssue"
          :to="prevIssueLink()"
          class="issue-footer-archive-btn"
          :aria-label="`Read Issue ${issueNumber - 1}`"
        >
          ◀ Issue {{ issueNumber - 1 }}
        </router-link>
        <span
          v-else
          class="issue-footer-archive-btn issue-footer-archive-btn-disabled"
          aria-label="No earlier issue"
        >
          ◀ Issue 0
        </span>
        <span class="issue-footer-archive-sep" aria-hidden="true">·</span>
        <span class="issue-footer-archive-now">Issue {{ issueNumber }}</span>
        <span class="issue-footer-archive-sep" aria-hidden="true">·</span>
        <router-link
          v-if="hasNextIssue"
          :to="nextIssueLink()"
          class="issue-footer-archive-btn"
          :aria-label="`Read Issue ${issueNumber + 1}`"
        >
          Issue {{ issueNumber + 1 }} ▶
        </router-link>
      </nav>
    </footer>
    </template>

    <!-- Mounted only while a capture is running. Off-screen, so it never
         affects the page it is rendered beside. -->
    <ShareCard
      v-if="cardSection"
      ref="shareCardRef"
      :section="cardSection"
      :league-name="leagueName"
    />
    <p v-if="shareImageError" class="issue-share-error" role="status">{{ shareImageError }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { renderPRPage, type RenderedPRCopy } from '@/editorial/render-pr'
import { detectCoverStory, detectPointsCoverStory } from '@/editorial/cover-story'
import { categoriesFixtureToLeagueData } from '@/editorial/fixtureAdapter'
import { sleeperLeagueToCategoryData } from '@/editorial/adapters/sleeperAdapter'
import { espnLeagueToCategoryData } from '@/editorial/adapters/espnAdapter'
import { yahooLeagueToCategoryData } from '@/editorial/adapters/yahooAdapter'
import type {
  CategoryLeagueData,
  LeagueDataH2HPoints,
  LeagueDataPointsMatchup,
} from '@/editorial/types'
import {
  renderPointsMatchupsPage,
  type RenderedPointsMatchupsCopy,
} from '@/editorial/render-matchups-points'
import { espnSportFor } from '@/utils/espnSport'
import { useLeaguesStore } from '@/stores/leaguesNew'
import { useIssueStore } from '@/stores/issueState'
import { usePlatformsStore } from '@/stores/platforms'
import { deriveSeasonStage } from '@/editorial/detection/helpers'
import { hasPlayedGames } from '@/editorial/leagueCore'
import { issueSeasonStarted } from '@/composables/useIssueChrome'
import { loadIssue as assembleIssue } from '@/editorial/issue/loadIssue'
import { fetchLeagueRules } from '@/services/leagueRules'
import { buildLiveDeck } from '@/editorial/issue/buildLiveDeck'
import { presentEnabled } from '@/composables/usePresentMode'
import UfdHandoff from '@/components/issue/UfdHandoff.vue'
import ScenarioCards from '@/components/issue/ScenarioCards.vue'
import ShareCard from '@/components/issue/ShareCard.vue'
import MondayDesk from '@/components/issue/MondayDesk.vue'
import { buildMondayDesk } from '@/editorial/issue/buildMondayDesk'
import {
  teamsStillPlaying,
  buildRemainingIndex,
  buildPendingIndex,
  projectSides,
  scheduleUrl,
  type PendingPlayer,
} from '@/editorial/points/liveRemaining'
import {
  projectionsUrl,
  buildDraftBaseline,
  ASSUMED_SCORING,
} from '@/editorial/points/sleeperProjections'
import { rankRosterStrength } from '@/editorial/points/rosterStrength'
import { foldSeason, seriesFor, describeSeries, type HeadToHead } from '@/editorial/points/headToHead'
import { buildMatchupStorylines } from '@/editorial/points/matchupStorylines'
import { chooseHandoffs, handoffKeyFor } from '@/editorial/issue/handoff'
import {
  isShareable,
  prefersShareSheet,
  shareFilename,
  shareOrDownload,
  CARD_W,
  CARD_H,
} from '@/editorial/share/shareCard'
import { elementToPng } from '@/editorial/present/exportSlides'
import { isPresentable } from '@/editorial/issue/types'
import type { Issue, IssueSection } from '@/editorial/issue/types'
import { stripEmojiForEditorial } from '@/editorial/detect-lede'
import LiveLoadError from '@/components/demo/LiveLoadError.vue'
import UnsupportedFormatPanel from '@/components/editorial/UnsupportedFormatPanel.vue'
import {
  buildDraftStoryFacts,
  draftLede,
  numberWord,
  positionWord,
} from '@/editorial/points/draftStory'
import { getTeam } from '@/fixtures/categoriesLeague'
import { readIssueSnapshot, writeIssueSnapshot } from '@/services/issueArchive'
import { synthesizeIssue, canSynthesizeIssue } from '@/editorial/synthesizeIssue'

defineEmits<{ (e: 'open-signup'): void }>()

const route = useRoute()
const leaguesStore = useLeaguesStore()
const issueStore = useIssueStore()

/* ─────────────────────────────────────────────────────────────────
   LIVE DATA — same pattern as BeatFeedView. Fixture is the default;
   live league data swaps in when a leagueId resolves.
───────────────────────────────────────────────────────────────── */

const fixtureData = categoriesFixtureToLeagueData()
const liveData = shallowRef<CategoryLeagueData | null>(null)
const liveError = ref<string | null>(null)
const liveLoading = ref(false)
// Set when the adapter resolves to a non-category, non-points format
// (Phase 1.6: h2h-points graduates to its own render path below).
const unsupportedFormat = ref<string | null>(null)
const unsupportedLeagueName = ref<string | null>(null)
// H2H points data + editorial — populated when format === 'h2h-points'.
const livePointsData = shallowRef<LeagueDataH2HPoints | null>(null)
const livePointsEditorial = shallowRef<RenderedPointsMatchupsCopy | null>(null)

/** Points-mode team lookup — same shape as the category-mode
 *  lookupTeam but reads from livePointsData. Synthesizes a stub
 *  when the id isn't in the teams list so the template never
 *  crashes on an unknown reference. */
function pointsTeamLookup(id: string) {
  const t = livePointsData.value?.teams.find((x) => x.id === id)
  if (t) return t
  return {
    id,
    name: `Team ${id}`,
    ownerName: '',
    ownerInitials: (id || '?').slice(0, 2).toUpperCase(),
    avatarUrl: undefined,
    avatarColor: 'oklch(0.40 0.05 90), oklch(0.25 0.05 90)',
    isMyTeam: false,
  }
}

/** Per-matchup line (eyebrow + status) from the editorial render. */
function pointsLine(id: string) {
  return (
    livePointsEditorial.value?.matchupCopy[id]
    ?? { eyebrow: '', status: '' }
  )
}

/** Team that drives the matchup-of-week cover portrait — the leader of
 *  the hero matchup (or the away team when scoreline is tied). Null when
 *  the editorial layer didn't pick a hero (no matchups yet, league
 *  hasn't started). Used only by the matchup-of-week fallback cover. */
const pointsCoverTeam = computed(() => {
  const hero = livePointsEditorial.value?.matchupOfWeek
  const data = livePointsData.value
  if (!hero || !data) return null
  const m = data.currentWeekMatchups?.find((x) => x.id === hero.matchupId)
  if (!m) return null
  const leaderId = m.homePoints >= m.awayPoints ? m.homeTeamId : m.awayTeamId
  return data.teams.find((t) => t.id === leaderId) ?? null
})

/** Season-arc cover story for points leagues (THRONE_CHANGE / WILD_ARC /
 *  DYNASTY_LOCK). Null when there's no arc to tell — the cover then falls
 *  back to the matchup of the week. */
const pointsCoverStory = computed(() => {
  const d = livePointsData.value
  if (!d) return null
  return detectPointsCoverStory(d)
})

/** Unified points cover: prefers the season arc (with stat chips) and
 *  falls back to the matchup of the week (with a score sub-line). */
/**
 * The lead section, promoted to the cover.
 *
 * The strongest sentence in the issue was sitting a full screen below
 * a logo — "Mighty Mallards project to win this league" is a lead;
 * "five running backs came off the board" is a fact. The issue already
 * decides its own lead by priority, so the cover just takes it.
 *
 * Null until the issue assembles, which is why the draft cover below
 * still exists: it carries the page for the moment before projections
 * land, and is then replaced by something better.
 */
const issueLead = computed(() => assembledIssue.value?.sections[0] ?? null)

/**
 * Whether the masthead should say "Week N" or "Preseason".
 *
 * ASKS THE ISSUE, not a parallel test. The page previously used
 * `hasPlayedGames` (standings show a decided game) while `loadIssue`
 * chose its edition on `hasCompletedWeek` (a week has closed). Two
 * questions, treated as one, and on the Thursday night of week one they
 * gave opposite answers: the masthead read "Issue 1 · Preseason · 2026
 * — before a snap of it has been played" directly above a section
 * headlined "The board after 1 week."
 *
 * `Issue.week` is already the contract's own answer — 0 before kickoff —
 * so the assembled issue and the words above it cannot disagree.
 * Falls back to the standings test only for the legacy path, which
 * builds no Issue to ask.
 */
const pointsStageStarted = computed(() => {
  const issue = assembledIssue.value
  if (issue) return issue.week > 0
  return pointsSeasonStarted.value
})

/**
 * Which issue this is, and which week it covers.
 *
 * Issue 1 is the preseason — the draft, the projections, the board
 * before anything has happened. Issue 2 lands on the Tuesday after week
 * one's Monday night game and is about week one. So the number is
 * completed weeks plus one, and it comes from the ISSUE rather than
 * from `leg`.
 *
 * `leg` gave the same answer only by coincidence, and only while
 * Sleeper advances it on time. Reading the issue means the number
 * cannot drift from the thing printed underneath it.
 */
const pointsIssueNumber = computed(() => {
  const issue = assembledIssue.value
  if (issue) return issue.week + 1
  return Math.max(1, livePointsData.value?.currentWeek ?? 1)
})

/**
 * The week the issue COVERS, which is not the week we are living in.
 *
 * On the Thursday of week two the live week is 2 but the issue is about
 * week one — `buildWeeklyIssue` already sets `week` to the last one that
 * finished, for exactly this reason ("publishing 'Week 6' on Tuesday
 * about week 5's results is how an issue misdates itself"). The
 * masthead was still reading the live week and undoing that.
 */
const pointsIssueWeek = computed(() => assembledIssue.value?.week ?? 0)

/**
 * The number printed anywhere on the page.
 *
 * The category path counts issues off `currentWeek - 1`; the points
 * path counts them off the assembled issue. Both are right for their
 * own pipeline and wrong for the other's, so the footer said "End of
 * Issue 1" under a masthead reading "Issue 2" the moment week one
 * closed. One source, whichever pipeline built the page.
 */
const displayedIssueNumber = computed(() =>
  livePointsData.value ? pointsIssueNumber.value : issueNumber.value,
)

/**
 * The sections rendered as blocks down the page.
 *
 * Usually everything after the lead, because the lead IS the cover and
 * repeating it immediately underneath is the same sentence twice.
 *
 * But the cover only carries a headline, a support line and chips — so
 * when the lead has rows or cards, dropping it takes real content off
 * the page with it. In season the lead is the week's results, and
 * slicing it away silently deleted the scoreboard. A repeated headline
 * is what a magazine does anyway: the cover announces it, the page
 * inside carries the story.
 */
/**
 * The body renders EVERY section, including the one on the cover —
 * a lead story with rows still owes the reader those rows. What it
 * must not do is print the cover's sentence again, so the template
 * suppresses the header on index 0. Returning `slice(1)` instead
 * would silently drop the lead's content; keeping the header was
 * what made every issue open with the same line twice.
 */
const issueBody = computed(() => {
  const sections = assembledIssue.value?.sections ?? []
  // ...unless the lead has nothing BUT its sentence. Then the cover has
  // said all of it, and keeping it left a bare eyebrow ("The heist")
  // sitting alone above the next section.
  const lead = sections[0]
  if (lead && !lead.rows?.length && !lead.cards?.length) return sections.slice(1)
  return sections
})
/** Whether a section is the one already stated on the cover. */
const isCoverSection = (i: number) =>
  !!issueLead.value && issueBody.value[i]?.id === issueLead.value.id

const pointsCover = computed(() => {
  const lead = issueLead.value
  if (lead) {
    return {
      eyebrow: lead.eyebrow,
      headline: lead.headline,
      body: lead.support ?? '',
      statChips: lead.chips ?? [],
      portraitTeamId: lead.visual?.teamIds[0] ?? null,
      subContext: '',
    }
  }

  // Preseason: the draft IS the cover story.
  //
  // Before kickoff there are no results, so the matchup cover falls
  // back to "Kickoff hasn't happened yet" — the weakest possible lead,
  // and the same sentence the sections below already repeat. The draft
  // is the one thing that has actually happened, and it is what the
  // league is arguing about in the days after it.
  if (!pointsSeasonStarted.value && draftFacts.value) {
    const f = draftFacts.value
    const lede = draftLede(f, (id) => lookupTeam(id).name)
    if (lede) {
      const qb = f.firstAtPosition.find((x) => x.position === 'QB')
      const chips: { value: string; label: string }[] = [
        { value: String(f.totalPicks), label: 'picks' },
        { value: String(f.rounds), label: 'rounds' },
      ]
      if (qb) chips.push({ value: `#${qb.pickOverall}`, label: 'first QB' })
      return {
        eyebrow: 'The draft',
        headline: lede,
        body: f.firstPick
          ? `${lookupTeam(f.firstPick.draftedByTeamId).name} opened with ${f.firstPick.playerName}. The season starts when the games do.`
          : 'The board is set. The season starts when the games do.',
        statChips: chips,
        portraitTeamId: f.firstPick?.draftedByTeamId ?? null,
        subContext: '',
      }
    }
  }

  const arc = pointsCoverStory.value
  if (arc) {
    return {
      eyebrow: arc.eyebrow,
      headline: arc.headline,
      body: arc.body,
      statChips: arc.chips.map(([value, label]) => ({ value, label })),
      portraitTeamId: arc.teamId,
      subContext: '',
    }
  }
  const m = livePointsEditorial.value?.matchupOfWeek
  if (!m) return null
  return {
    eyebrow: m.eyebrow,
    headline: m.headline,
    body: m.body,
    statChips: [] as { value: string; label: string }[],
    portraitTeamId: pointsCoverTeam.value?.id ?? null,
    subContext: m.subContext,
  }
})

/** Resolves the cover portrait team from whichever cover won. */
const pointsCoverTeamResolved = computed(() => {
  const id = pointsCover.value?.portraitTeamId
  if (!id) return null
  return livePointsData.value?.teams.find((t) => t.id === id) ?? null
})

/* ─────────────────────────────────────────────────────────────────
   POINTS POWER RANKINGS + DEPARTMENTS (Phase 2)
   Now that the adapter populates standings + seasonRankHistory, the
   points Issue gets the same two sections the category Issue has. All
   copy stays in record / wins / spots language — no "cats".
───────────────────────────────────────────────────────────────── */

const pointsStandingsSorted = computed(() => {
  const s = livePointsData.value?.standings ?? []
  return [...s].sort((a, b) => a.rank - b.rank)
})

/**
 * Has this league played anything yet?
 *
 * Between a draft and kickoff every team is 0-0, so the standings are
 * an ARBITRARY ORDER rather than a ladder. The guards below all hang
 * off this: a 1-10 board, a named "cellar" team and a "tightest race"
 * are each a claim about results, and there are none.
 *
 * The standalone Power Rankings page already guards this, but the
 * Issue's points branch renders its OWN ladder, cellar and quick reads
 * — so it needs its own guard, not the other page's.
 */
/**
 * A team's line on an upcoming card: board position and record.
 *
 * Before kickoff every card printed "0.0", five times over — a
 * scoreline for a game that has not happened. Where a team sits and
 * what they have done is what a reader is actually weighing.
 */
function matchupSeed(teamId: string): string {
  const rank = issueBoardRank.value?.get(teamId)
  const s = (livePointsData.value?.standings ?? []).find((row) => row.teamId === teamId)
  const record = s ? `${s.catWins}-${s.catLosses}${s.catTies ? `-${s.catTies}` : ''}` : ''
  return [rank ? `No. ${rank}` : '', record].filter(Boolean).join(' · ')
}

const pointsSeasonStarted = computed(
  () => !!livePointsData.value && hasPlayedGames(livePointsData.value),
)

/**
 * Whether the live deck has anything to walk through.
 *
 * Uses the same builder the deck route uses rather than a second
 * "are there games?" rule — so the button and the deck can never
 * disagree, and nobody clicks through to an empty presentation.
 */
/**
 * The Monday desk: the week's endgame, above the fold while the week
 * is split. Ephemeral — assembled from live matchups on every open,
 * part of no snapshot. Gates itself on evidence (some games decided,
 * some alive), so no weekday check appears here.
 */
/**
 * Team → rank, taken from whichever section of the current issue
 * carries the ranked board. The preseason issue ranks the field in
 * `the-field`; the weekly one in `power-rankings`.
 */
const issueBoardRank = computed(() => {
  const sections = assembledIssue.value?.sections ?? []
  for (const id of ['power-rankings', 'the-field']) {
    const cards = sections.find((s) => s.id === id)?.cards
    if (cards?.length) return new Map(cards.map((c) => [c.teamId, c.rank]))
  }
  return null
})

/**
 * Why each game matters, before it is played.
 *
 * Assembled HERE rather than in `render-matchups-points` because two
 * of the best rungs are not on the league contract: the power board is
 * built by this view, and the all-time series arrives lazily after
 * first paint. The ladder itself is pure and lives in
 * `matchupStorylines`.
 */
const matchupStories = computed(() => {
  const d = livePointsData.value
  const games = d?.currentWeekMatchups ?? []
  if (!d || games.length === 0) return new Map<string, string[]>()

  const rank = issueBoardRank.value
  const standing = new Map((d.standings ?? []).map((s) => [s.teamId, s]))
  const ownerOf = new Map(d.teams.map((t) => [t.id, t.ownerId]))
  const careers = d.careerRecords ?? []

  // The all-time wins record, and everyone level on it. Shared records
  // are the ones with something at stake this week.
  const mostWins = careers.reduce((m, c) => Math.max(m, c.wins), 0)
  const winsRecord = mostWins > 0
    ? {
        wins: mostWins,
        holders: careers.filter((c) => c.wins === mostWins && c.teamId)
          .map((c) => c.teamId as string),
      }
    : undefined
  const careerWinsOf = new Map(
    careers.filter((c) => c.teamId).map((c) => [c.teamId as string, c.wins]),
  )

  // Last closed week's scores, for the two-extremes rung.
  const weeks = [...new Set((d.weeklyScores ?? []).map((w) => w.week))].sort((a, b) => a - b)
  const lastWeek = weeks[weeks.length - 1]
  const lastPoints = new Map(
    (d.weeklyScores ?? []).filter((w) => w.week === lastWeek).map((w) => [w.teamId, w.points]),
  )

  const side = (teamId: string) => {
    const st = standing.get(teamId)
    return {
      teamId,
      name: lookupTeam(teamId).name,
      rank: rank?.get(teamId),
      wins: st?.catWins ?? 0,
      losses: st?.catLosses ?? 0,
      ties: st?.catTies ?? 0,
      streak: st?.streak,
      lastWeekPoints: lastPoints.get(teamId),
      careerWins: careerWinsOf.get(teamId),
    }
  }

  const stories = buildMatchupStorylines({
    fieldSize: d.teams.length,
    winsRecord,
    matchups: games.map((m) => {
      const s = seriesFor(headToHead.value ?? undefined, ownerOf.get(m.homeTeamId), ownerOf.get(m.awayTeamId))
      return {
        matchupId: m.id,
        home: side(m.homeTeamId),
        away: side(m.awayTeamId),
        series: describeSeries(s, lookupTeam(m.homeTeamId).name),
        // Null series covers "met once" as well, so a first meeting is
        // only claimed when the history is genuinely empty — and only
        // once the history has actually loaded.
        neverMet: !!headToHead.value && s === null,
      }
    }),
  })
  return new Map(stories.map((st) => [st.matchupId, st.lines]))
})

/** The game with the best story. Null when nothing cleared a rung. */
const heroMatchupId = computed(() => {
  const d = livePointsData.value
  if (!d?.currentWeekMatchups?.length) return null
  const lines = matchupStories.value
  const best = [...lines.entries()].find(([, l]) => l.length > 0)
  return best?.[0] ?? null
})

const mondayDesk = computed(() => {
  const d = livePointsData.value
  if (!d) return null

  // The board the leader is climbing.
  //
  // Read from the issue THIS PAGE IS SHOWING rather than recomputed,
  // which settles two problems at once. In week one there are no
  // completed weeks, so a power score computed from results would rank
  // the room arbitrarily and hand out badges for nothing; the
  // preseason issue's projection board is the honest pregame
  // expectation and it is right there. And in season it guarantees the
  // desk and the board a reader is scrolling past cannot disagree
  // about who sits where.
  const board = issueBoardRank.value
  if (!board) return null

  return buildMondayDesk({
    // Hydrated matchups when the lazy fetch has landed, raw otherwise.
    // On Sleeper the raw ones carry no projection, so the desk stays
    // silent until `liveProjected` arrives rather than guessing.
    matchups: liveProjected.value ?? d.currentWeekMatchups ?? [],
    priorRank: (id) => board.get(id),
    fieldSize: board.size,
    recordOf: (id) => {
      const s = (d.standings ?? []).find((row) => row.teamId === id)
      return s ? { wins: s.catWins, losses: s.catLosses, ties: s.catTies } : undefined
    },
    stillToPlay: (id) => livePending.value[id],
    teamName: (id) => lookupTeam(id).name,
    team: (id) => lookupTeam(id),
  })
})

/**
 * Current-week matchups with a projected final per side.
 *
 * Lazy and best-effort: the projections payload is large, and the
 * desk is the only thing that wants it in season, so the page never
 * waits on this. Failure leaves the ref null and the desk simply
 * does not appear — the same outcome as a platform that publishes
 * no lineups.
 */
const liveProjected = ref<LeagueDataPointsMatchup[] | null>(null)
/** Starters a team is still waiting on, by team id. */
const livePending = ref<Record<string, PendingPlayer[]>>({})
/**
 * Projection board — team id to rank, strongest first.
 *
 * The FIRST weekly issue has no prior board: `previousPowerRanks`
 * rewinds one completed week, and after week one there is nothing
 * behind it. Ranking on the board the week produced would let a win
 * justify its own number, so the honest pregame ranking is the one
 * the preseason issue published — projected roster strength. Built
 * from the projections this page already fetches for the desk, so it
 * costs nothing extra.
 */
const projectionBoard = ref<Map<string, number> | null>(null)
/** Projected points a week, per team — the prior the early-season
 *  board regresses toward. */
const projectionStrength = ref<Map<string, number> | null>(null)

/**
 * Every manager's record against every other, all-time.
 *
 * Expensive — one request per week per season, about 140 for a
 * ten-year league — so it is fetched after the page has painted and
 * the issue is rebuilt when it lands. Sleeper only: it is the one
 * platform whose history is readable without the reader's own
 * credentials.
 */
const headToHead = ref<HeadToHead | null>(null)
let projSeq = 0
let h2hSeq = 0

async function hydrateHeadToHead() {
  headToHead.value = null
  const d = livePointsData.value
  const record = strictLeagueRecord.value
  if (!d || record?.platform !== 'sleeper' || !record.platform_league_id) return

  const token = ++h2hSeq
  try {
    // Walk back through `previous_league_id`, which is how Sleeper
    // chains a league to the one it continues.
    const seasons: { id: string; end: number }[] = []
    let id: string | undefined = record.platform_league_id
    for (let i = 0; i < 12 && id; i++) {
      const lg: {
        league_id?: string
        previous_league_id?: string | null
        settings?: { playoff_week_start?: number }
      } | null = await fetch(`https://api.sleeper.app/v1/league/${id}`).then((r) =>
        r.ok ? r.json() : null,
      )
      if (!lg?.league_id) break
      // playoff_week_start of 0 means UNSET, not "no playoffs".
      const start = Number(lg.settings?.playoff_week_start)
      seasons.push({ id: lg.league_id, end: start > 0 ? start - 1 : 14 })
      id = lg.previous_league_id ?? undefined
    }
    if (token !== h2hSeq) return

    const series: HeadToHead['series'] = {}
    for (const s of seasons) {
      const rosters = await fetch(`https://api.sleeper.app/v1/league/${s.id}/rosters`).then((r) =>
        r.ok ? r.json() : [],
      )
      const ownerOfRoster: Record<number, string | undefined> = {}
      for (const r of rosters as { roster_id: number; owner_id?: string }[]) {
        ownerOfRoster[r.roster_id] = r.owner_id ?? undefined
      }
      const weeks = await Promise.all(
        Array.from({ length: s.end }, (_, i) =>
          fetch(`https://api.sleeper.app/v1/league/${s.id}/matchups/${i + 1}`).then((r) =>
            r.ok ? r.json() : [],
          ),
        ),
      )
      if (token !== h2hSeq) return
      foldSeason(series, weeks, ownerOfRoster)
    }
    if (token !== h2hSeq) return
    headToHead.value = { series }
    void rebuildIssue()
  } catch {
    // The issue is correct without it; it is simply less interesting.
  }
}

/** The pregame board, for the first weekly issue of a season. */
function buildBoard(projections: unknown) {
  const d = livePointsData.value
  const rosters = d?.currentWeekRosters
  if (!d || !rosters || !d.rosterPositions?.length) return
  const baseline = buildDraftBaseline(projections, ASSUMED_SCORING)
  if (!baseline) return
  const players = Object.entries(rosters).flatMap(([teamId, ids]) =>
    ids.map((playerId) => ({
      playerId,
      position: baseline.positionOf(playerId) ?? '',
      teamId,
    })),
  )
  const strength = rankRosterStrength(players, baseline.pointsOf, d.rosterPositions)
  if (strength.length < 4) return
  projectionBoard.value = new Map(strength.map((t, i) => [t.teamId, i + 1]))
  projectionStrength.value = new Map(strength.map((t) => [t.teamId, t.pointsPerWeek]))
  // The issue was assembled before this landed; rebuild it so the
  // week-one upset and the ranks on results can appear.
  void rebuildIssue()
}

async function hydrateLiveProjections() {
  liveProjected.value = null
  livePending.value = {}
  projectionBoard.value = null
  projectionStrength.value = null
  const d = livePointsData.value
  if (!d) return
  const starters = d.currentWeekStarters
  const rosters = d.currentWeekRosters
  // Two jobs, two preconditions. The DESK needs a game in flight and
  // a lineup; the pregame BOARD needs only rosters, and the first
  // weekly issue wants it on a Tuesday when nothing is live. Gating
  // both on "something is live" left week one with no board at all.
  const wantDesk =
    !!starters &&
    Object.keys(starters).length > 0 &&
    (d.currentWeekMatchups ?? []).some((m) => m.status === 'live')
  const wantBoard = !!rosters && Object.keys(rosters).length > 0 && !!d.rosterPositions?.length
  if (!wantDesk && !wantBoard) return

  const token = ++projSeq
  try {
    const [schedule, projections] = await Promise.all([
      fetch(scheduleUrl(d.currentSeason)).then((r) => (r.ok ? r.json() : [])),
      fetch(projectionsUrl(Number(d.currentSeason))).then((r) => (r.ok ? r.json() : [])),
    ])
    if (token !== projSeq) return
    if (!wantDesk) {
      buildBoard(projections)
      return
    }
    const remaining = buildRemainingIndex(
      Array.isArray(projections) ? projections : [],
      teamsStillPlaying(Array.isArray(schedule) ? schedule : [], d.currentWeek),
    )
    liveProjected.value = projectSides({
      matchups: d.currentWeekMatchups ?? [],
      startersByTeam: starters,
      remainingFor: remaining,
    })

    // Who each side is waiting on, for copy that can name them.
    const pendingOf = buildPendingIndex(
      Array.isArray(projections) ? projections : [],
      teamsStillPlaying(Array.isArray(schedule) ? schedule : [], d.currentWeek),
    )
    const pending: Record<string, PendingPlayer[]> = {}
    for (const [teamId, ids] of Object.entries(starters)) {
      const left = ids.map(pendingOf).filter((p): p is PendingPlayer => !!p)
      if (left.length > 0) pending[teamId] = left
    }
    livePending.value = pending

    buildBoard(projections)
  } catch {
    // Offline or rate-limited. The desk stays away.
  }
}

const hasLiveDeck = computed(() => {
  const d = livePointsData.value
  if (!d) return false
  return (
    buildLiveDeck({
      leagueName: d.leagueName,
      season: d.currentSeason,
      week: d.currentWeek,
      matchups: d.currentWeekMatchups ?? [],
      teamName: (id) => lookupTeam(id).name,
    }) !== null
  )
})

/**
 * Which UFD hand-offs this issue earns, capped and ordered by intent.
 *
 * Computed from what is actually on the page, so a week with no trade
 * does not leave a hole and a week with everything does not stack
 * three promos.
 *
 * Gated on `routeLeagueId` — this view is only ever reached
 * authenticated, and the copy says "your league" throughout. The
 * public share page renders from a different component entirely and
 * must never pick these up.
 */
const handoffs = computed(() => {
  if (!routeLeagueId.value) return []
  const available = [
    ...issueBody.value.map((s) => s.id),
    ...(pointsSeasonStarted.value ? ['live-matchups'] : []),
  ]
  return chooseHandoffs(available)
})
const handoffFor = (sectionId: string) =>
  handoffs.value.find((h) => h.key === handoffKeyFor(sectionId))

/* ── Shareable images ─────────────────────────────────────────────
   One section, one PNG, straight into a league chat. The card is
   mounted off-screen for the duration of the capture rather than kept
   in the DOM for every section on the page — twelve hidden 1080x1350
   frames would be twelve copies of every crest, on a page that already
   loads the real ones. */
const cardSection = ref<IssueSection | null>(null)
const shareCardRef = ref<InstanceType<typeof ShareCard> | null>(null)
const sharingId = ref<string | null>(null)
const sharedId = ref<string | null>(null)

const imageLabel = (id: string) => {
  if (sharingId.value === id) return '…'
  if (sharedId.value === id) return '✓ Saved'
  return '↓ Image'
}

async function shareSection(sec: IssueSection) {
  if (sharingId.value) return
  sharingId.value = sec.id
  sharedId.value = null
  cardSection.value = sec
  try {
    // Two ticks: one to mount the card, one to let it lay out before
    // html-to-image measures it.
    await nextTick()
    await nextTick()
    const el = shareCardRef.value?.frame
    if (!el) throw new Error('The card did not render.')
    const blob = await elementToPng(el, CARD_W, CARD_H, 2)
    const outcome = await shareOrDownload(
      blob,
      shareFilename(leagueName.value, sec),
      `${leagueName.value} — ${sec.eyebrow}`,
    )
    if (outcome !== 'dismissed') {
      sharedId.value = sec.id
      setTimeout(() => {
        if (sharedId.value === sec.id) sharedId.value = null
      }, 4000)
    }
  } catch (err) {
    console.error('[share] could not build the image', err)
    shareImageError.value = 'That image would not build. Try again in a moment.'
    setTimeout(() => { shareImageError.value = null }, 6000)
  } finally {
    sharingId.value = null
    cardSection.value = null
  }
}
const shareImageError = ref<string | null>(null)

/**
 * Whether this issue can be handed to somebody without an account.
 *
 * Sleeper's API is public, so a visitor's browser can rebuild the
 * league on its own. ESPN and Yahoo need the owner's cookies, which a
 * URL cannot carry.
 */
const canShare = computed(
  () => strictLeagueRecord.value?.platform === 'sleeper' && !!routeLeagueId.value,
)
const shareLabel = ref('Share this issue')

async function shareIssue(): Promise<void> {
  // Never hand out a localhost link. The whole point of the button is
  // that somebody ELSE opens it, and http://localhost:5173/i/... is
  // dead on every machine but this one.
  const origin = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(window.location.origin)
    ? 'https://www.theleaguebeat.com'
    : window.location.origin
  const url = `${origin}/i/${routeLeagueId.value}`
  const title = `${strictLeagueRecord.value?.league_name ?? 'The League Beat'} — this week's issue`

  // On a phone the sheet reaches a group chat in one tap, which is
  // where these actually go. On a laptop it is three clicks past a
  // list of AirDrop targets and Reading List to do what one click of
  // "copy" already did — and the link is going to be pasted into
  // Discord or a group chat anyway. Same touch test the share-card
  // image uses; macOS advertises the API and does not want it.
  if (prefersShareSheet() && navigator.share) {
    try {
      await navigator.share({ title, url })
      return
    } catch (err) {
      // Dismissed is a decision, not a failure. Copying a link the user
      // just declined to send is not a helpful fallback.
      if ((err as DOMException)?.name === 'AbortError') return
      // Anything else — a target that refused the payload — still
      // deserves the link.
    }
  }

  try {
    await navigator.clipboard.writeText(url)
    shareLabel.value = 'Link copied'
  } catch {
    shareLabel.value = url
  }
  setTimeout(() => { shareLabel.value = 'Share this issue' }, 2600)
}

/** Which sections the assembled issue has taken over. */
const issueCovers = (id: string) =>
  !!assembledIssue.value?.sections.some((s) => s.id === id)

/**
 * Whether the points Issue has a ladder to show.
 *
 * Stands down once the assembled issue carries its own power
 * rankings. The legacy ladder is ordered by RECORD and the issue's is
 * ordered by ALL-PLAY POWER — they disagree by design, and printing
 * both on one page is the page arguing with itself about who is best.
 * The issue's version wins because it is the one present mode shows.
 */
const hasPointsPR = computed(
  () =>
    pointsSeasonStarted.value &&
    pointsStandingsSorted.value.length > 0 &&
    !issueCovers('power-rankings'),
)

/** One-paragraph lede over the points ladder: leader separation and
 *  the cellar gap, in wins. Null for tiny or tied tables. */
const pointsPrLede = computed<string | null>(() => {
  const sorted = pointsStandingsSorted.value
  if (sorted.length < 4) return null
  const leader = sorted[0]
  const second = sorted[1]
  const cellar = sorted[sorted.length - 1]
  const secondToLast = sorted[sorted.length - 2]
  const leaderName = pointsTeamLookup(leader.teamId).name
  const cellarName = pointsTeamLookup(cellar.teamId).name
  const leaderLead = leader.catWins - second.catWins
  const cellarGap = secondToLast.catWins - cellar.catWins
  const parts: string[] = []
  if (leaderLead >= 4) parts.push(`${leaderName} leads by ${leaderLead} wins, clear at the top.`)
  else if (leaderLead >= 2) parts.push(`${leaderName} holds the top by ${leaderLead}.`)
  else if (leaderLead >= 1) parts.push(`${leaderName} leads by a single win.`)
  else parts.push(`The top is a coin flip.`)
  if (cellarGap >= 3) parts.push(`${cellarName} sits ${cellarGap} back at the bottom.`)
  return parts.join(' ')
})

const pointsCellarStanding = computed(() => {
  // Naming a bottom team before a game is played singles somebody out
  // for losing a sort, not a season.
  if (!pointsSeasonStarted.value) return null
  const sorted = pointsStandingsSorted.value
  return sorted.length >= 4 ? sorted[sorted.length - 1] : null
})
const pointsCellarTeam = computed(() => {
  const id = pointsCellarStanding.value?.teamId
  return id ? pointsTeamLookup(id) : null
})

interface PointsDeptCard { key: string; label: string; value: string }

/** Four quick reads for the points Departments grid, derived from
 *  standings + rank history. Each only fires when it has real data. */
const pointsQuickReads = computed<PointsDeptCard[]>(() => {
  // Every quick read here is standings-derived: tightest race, biggest
  // climb, longest streak. With nothing played they would all describe
  // an ordering rather than a result.
  if (!pointsSeasonStarted.value) return []
  const standings = pointsStandingsSorted.value
  const hist = livePointsData.value?.seasonRankHistory ?? []
  const teams = livePointsData.value?.teams ?? []
  const nameOf = (id: string) => pointsTeamLookup(id).name
  const cards: PointsDeptCard[] = []

  // Tightest race — smallest adjacent gap in the ladder.
  if (standings.length >= 2) {
    let best: { a: string; b: string; gap: number } | null = null
    for (let i = 0; i < standings.length - 1; i++) {
      const gap = Math.abs(standings[i].catWins - standings[i + 1].catWins)
      if (!best || gap < best.gap) best = { a: standings[i].teamId, b: standings[i + 1].teamId, gap }
    }
    if (best) {
      cards.push({
        key: 'tightest',
        label: 'Tightest race',
        value: best.gap === 0
          ? `${nameOf(best.a)} and ${nameOf(best.b)}, dead even.`
          : `${nameOf(best.a)} by ${best.gap} over ${nameOf(best.b)}.`,
      })
    }
  }

  // Biggest jump / longest fall — rank movement, week 1 to latest.
  if (hist.length >= 2) {
    const first = hist[0].ranks
    const last = hist[hist.length - 1].ranks
    let climber: { id: string; delta: number } | null = null
    let faller: { id: string; delta: number } | null = null
    for (const t of teams) {
      const f = first[t.id]
      const l = last[t.id]
      if (f == null || l == null) continue
      const delta = f - l // positive = climbed (rank number fell)
      if (delta > 0 && (!climber || delta > climber.delta)) climber = { id: t.id, delta }
      if (delta < 0 && (!faller || delta < faller.delta)) faller = { id: t.id, delta }
    }
    if (climber) {
      cards.push({
        key: 'jump',
        label: 'Biggest jump',
        value: `${nameOf(climber.id)} climbed ${climber.delta} ${climber.delta === 1 ? 'spot' : 'spots'} since week 1.`,
      })
    }
    if (faller) {
      const d = Math.abs(faller.delta)
      cards.push({
        key: 'fall',
        label: 'Longest fall',
        value: `${nameOf(faller.id)} dropped ${d} ${d === 1 ? 'spot' : 'spots'} since week 1.`,
      })
    }
  }

  // Longest streak — the longest active run, win or loss.
  if (standings.length) {
    let top = standings[0]
    for (const s of standings) if (s.streak.length > top.streak.length) top = s
    if (top.streak.type !== 'T' && top.streak.length >= 2) {
      cards.push({
        key: 'streak',
        label: 'Longest streak',
        value: `${nameOf(top.teamId)}: ${top.streak.length} straight ${top.streak.type === 'W' ? 'wins' : 'losses'}.`,
      })
    }
  }

  return cards.slice(0, 4)
})

const routeLeagueId = computed(
  () => (route.params.leagueId as string | undefined) ?? '',
)

const strictLeagueRecord = computed(() => {
  const uuid = route.params.leagueId
  if (typeof uuid !== 'string' || uuid.length === 0) return null
  return leaguesStore.leagues.find((l) => l.id === uuid) ?? null
})
const isStrictLiveMode = computed(() => typeof route.params.leagueId === 'string')

const liveLeagueId = computed<string | null>(() => {
  if (isStrictLiveMode.value) {
    return strictLeagueRecord.value?.platform_league_id ?? null
  }
  const v = route.query.leagueId
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : null
})
const livePlatform = computed<string | null>(() => {
  if (isStrictLiveMode.value) {
    return strictLeagueRecord.value?.platform ?? null
  }
  const v = route.query.platform
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : null
})

const platformLabel = computed(() => {
  const p = livePlatform.value
  if (p === 'yahoo') return 'Yahoo'
  if (p === 'espn') return 'ESPN'
  if (p === 'sleeper') return 'Sleeper'
  return 'your league'
})

/** Editorial-voice copy for the loading state. Avoids the
 *  "LOADING YAHOO ISSUE…" string the previous copy used, which
 *  parsed as "there's an issue loading Yahoo" — the word "issue"
 *  collides between the magazine sense and the SaaS sense. We
 *  name the issue number explicitly when the URL specifies one,
 *  and fall back to "this week's issue" for the latest. */
const loadingTitle = computed(() => {
  const archived = route.params.weekNumber
  if (typeof archived === 'string' && archived.length > 0) {
    const parsed = parseInt(archived, 10)
    if (Number.isFinite(parsed) && parsed >= 1) return `Setting Issue ${parsed} for press.`
  }
  return `Setting this week's issue for press.`
})
const loadingSubline = computed(() => {
  const league = strictLeagueRecord.value?.league_name
  if (league) return `Pulling ${league} from ${platformLabel.value}.`
  return `Pulling the week's results from ${platformLabel.value}.`
})

const data = computed<CategoryLeagueData>(() => liveData.value ?? fixtureData)

/* ─────────────────────────────────────────────────────────────────
   EDITORIAL PIPELINE
───────────────────────────────────────────────────────────────── */

/** Run the editorial pipeline on the raw data so detection (quick
 *  reads, etc.) sees the full season history. The cover body's "Week
 *  N" references are post-processed to match the issue number
 *  (currentWeek - 1) — see liveHeroForIssue below. */
const rawPR = computed<RenderedPRCopy>(() => renderPRPage(data.value))

/** Cover-story winner — picked from a wider candidate pool than the
 *  LADDER empty-hero alone. THRONE_CHANGE / WILD_ARC / CELLAR_LOCK /
 *  RACE_FINALE / DYNASTY_LOCK all compete for the cover; LEADER_HOLD
 *  is the baseline that wins only when nothing else fires. */
const coverWinner = computed(() => detectCoverStory(data.value))

/** The cover hero as rendered for display. When the cover-story
 *  detector produces a winner, we use its prebuilt copy directly.
 *  When it doesn't (rare — the LEADER_HOLD candidate is a baseline
 *  that almost always fires), we fall back to the rawPR hero with a
 *  week-label substitution. */
const issueHero = computed(() => {
  const winner = coverWinner.value
  const inProgress = data.value.currentWeek
  const displayed = issueWeek.value
  if (winner) {
    return {
      eyebrow: winner.eyebrow,
      headline: winner.headline,
      body: winner.body,
      statChips: winner.chips.map(([value, label]) => ({ value, label })),
      kicker: '',
      teamId: winner.teamId,
      opponentTeamId: winner.opponentTeamId,
    }
  }
  const hero = rawPR.value.hero
  if (!hero) return hero
  if (inProgress === displayed) return hero
  const wkPattern = new RegExp(`\\bWeek ${inProgress}\\b`, 'g')
  return {
    ...hero,
    body: hero.body.replace(wkPattern, `Week ${displayed}`),
    headline: hero.headline.replace(wkPattern, `Week ${displayed}`),
  }
})

const livePR = computed<RenderedPRCopy>(() => ({
  ...rawPR.value,
  hero: issueHero.value,
}))

const leagueName = computed(
  () => strictLeagueRecord.value?.league_name ?? data.value.leagueName ?? 'Your league',
)

// Issue number resolves from the URL (`/the-issue/:weekNumber`) when
// present, else defaults to the most recently published issue
// (currentWeek - 1). V0 renders the same live data for every week —
// past-issue persistence lands in V1 — but the route structure is in
// place now so prev/next nav and shareable archive URLs work.
const issueNumber = computed(() => {
  const raw = route.params.weekNumber
  if (typeof raw === 'string' && raw.length > 0) {
    const parsed = parseInt(raw, 10)
    if (Number.isFinite(parsed) && parsed >= 1) return parsed
  }
  return Math.max(1, data.value.currentWeek - 1)
})
const issueWeek = computed(() => issueNumber.value)
/** True when the active route shows an explicit past issue rather
 *  than the latest. Drives the "(viewing archive)" affordance and
 *  affects how the cover body's week labels are post-processed. */
const isArchiveRoute = computed(() => typeof route.params.weekNumber === 'string')
/** Latest published issue number — even when viewing an archived
 *  one, we expose this so the "next" button can navigate forward
 *  toward the latest, and to know whether the user is on the most
 *  recent issue (no "next" available).
 *
 *  Order of preference:
 *   1. issueStore.currentWeek — populated by the live adapter path
 *      (real-time truth, but null on first load of an archive URL).
 *   2. strictLeagueRecord.settings.current_week — Supabase-cached
 *      copy of the league's current week, present whenever the
 *      league row is loaded (works even on first archive page-load).
 *   3. data.currentWeek — last-resort fallback. SAFE only when the
 *      data isn't synthesized: synth's currentWeek is the synthetic
 *      "weekN + 1", which would make "latest" resolve to the very
 *      archive being viewed and hide the forward arrow. */
const latestIssueNumber = computed(() => {
  if (issueStore.currentWeek != null) {
    return Math.max(1, issueStore.currentWeek - 1)
  }
  const cached = strictLeagueRecord.value?.settings?.current_week
  if (typeof cached === 'number' && cached >= 1) {
    return Math.max(1, cached - 1)
  }
  if (data.value.synthesized) {
    // Without store or cache, we still know at least one issue exists
    // past the synthesized one (we wouldn't have synthesized it
    // otherwise). Return issueNumber + 1 as a safe floor.
    return issueNumber.value + 1
  }
  return Math.max(1, data.value.currentWeek - 1)
})

const coverTeam = computed(() => {
  const id = livePR.value.hero?.teamId
  if (!id) return null
  return lookupTeam(id)
})

const sortedStandings = computed(() =>
  [...data.value.standings].sort((a, b) => a.rank - b.rank),
)

/** Editorial lede for the Power Rankings section. Reads the SHAPE
 *  of the standings — leader's separation, middle pack
 *  compression, cellar gap — and writes one short paragraph the
 *  reader can scan before the table. Without it, the section was
 *  a bare leaderboard; with it, the table has narrative context.
 *  Returns null when we can't say something useful (very small
 *  leagues, or freshly-tied standings). */
const prCommentary = computed<string | null>(() => {
  const sorted = sortedStandings.value
  if (sorted.length < 4) return null

  const leader = sorted[0]
  const second = sorted[1]
  const cellar = sorted[sorted.length - 1]
  const secondToLast = sorted[sorted.length - 2]
  const leaderName = stripEmoji(lookupTeam(leader.teamId).name)
  const cellarName = stripEmoji(lookupTeam(cellar.teamId).name)

  const leaderLead = leader.catWins - second.catWins
  const cellarGap = secondToLast.catWins - cellar.catWins

  // Middle cluster — how many consecutive teams below the leader
  // sit within 5 cats of each other. Captures the "the chase pack
  // is tight" story when present. Math.abs because standings are
  // sorted by winPct, and a lower-ranked team can have more raw
  // catWins (different decision counts across the season). Without
  // abs, a negative gap silently satisfied `<= 5` and inflated the
  // cluster count.
  let middleCluster = 0
  for (let i = 1; i < sorted.length - 1; i++) {
    if (Math.abs(sorted[i].catWins - sorted[i + 1].catWins) <= 5) {
      middleCluster++
    } else {
      break
    }
  }

  // Tight chase pair — #2 and #3 within 2 cats of each other and
  // separated from #4 by a real gap. Names the pursuit so the lede
  // doesn't skip from "leader" straight to "cellar" when there's a
  // genuine race underneath. Captures the story the previous version
  // missed when middleCluster was only 1.
  //
  // ALSO Math.abs: same reason as middleCluster. ESPN issue 9 case
  // had Dem Bums (#2, 93-71) and Port Angeles (#3, 97-78). Subtracting
  // raw wins gave -4, which printed as "chase -4 cats apart" before
  // this fix.
  const third = sorted[2]
  const fourth = sorted[3]
  const chasePairGap = Math.abs(second.catWins - third.catWins)
  const chasePairBreakaway = Math.abs(third.catWins - fourth.catWins)
  const tightChasePair =
    chasePairGap <= 2 && chasePairBreakaway >= 4
      ? {
          firstName: stripEmoji(lookupTeam(second.teamId).name),
          secondName: stripEmoji(lookupTeam(third.teamId).name),
          gap: chasePairGap,
        }
      : null

  const parts: string[] = []
  if (leaderLead >= 15) {
    parts.push(`${leaderName} leads by ${leaderLead} cats — a separation that's hardened into a tier of its own.`)
  } else if (leaderLead >= 7) {
    parts.push(`${leaderName} carries a ${leaderLead}-cat lead over the chasers.`)
  } else if (leaderLead >= 3) {
    parts.push(`${leaderName} sits on top by ${leaderLead} cats — close enough that the chasers can still see them.`)
  } else if (leaderLead >= 1) {
    parts.push(`${leaderName} holds the top by ${leaderLead}.`)
  } else {
    parts.push(`The top is a coin flip.`)
  }

  // Order matters: a tight chase pair is the story when present —
  // takes precedence over the broader "cluster" or "middle thins"
  // framing because it names the pursuit specifically.
  if (tightChasePair) {
    if (tightChasePair.gap === 0) {
      // Special case: "chase tied in pursuit" parses as malformed.
      // Use a separate verb so the sentence holds together.
      parts.push(`${tightChasePair.firstName} and ${tightChasePair.secondName} are tied in pursuit.`)
    } else {
      const gapWord =
        tightChasePair.gap === 1 ? '1 cat apart' : `${tightChasePair.gap} cats apart`
      parts.push(`${tightChasePair.firstName} and ${tightChasePair.secondName} chase ${gapWord} in pursuit.`)
    }
  } else if (middleCluster >= 4) {
    parts.push(`Below the leader, ${middleCluster + 1} teams cluster within striking distance of each other.`)
  } else if (middleCluster >= 2) {
    parts.push(`Below, the middle thins out fast.`)
  }

  if (cellarGap >= 8) {
    parts.push(`${cellarName} sits ${cellarGap} cats adrift at the bottom.`)
  }

  return parts.join(' ')
})

const hasPrevIssue = computed(() => issueNumber.value > 1)
const hasNextIssue = computed(() => issueNumber.value < latestIssueNumber.value)

function prevIssueLink() {
  return `/leagues/${routeLeagueId.value}/the-issue/${issueNumber.value - 1}`
}
function nextIssueLink() {
  const next = issueNumber.value + 1
  // If "next" equals the latest, route to the canonical /the-issue
  // URL (no week param) so the latest issue lives at one URL.
  if (next === latestIssueNumber.value) {
    return `/leagues/${routeLeagueId.value}/the-issue`
  }
  return `/leagues/${routeLeagueId.value}/the-issue/${next}`
}

/* ─────────────────────────────────────────────────────────────────
   DRAFT SECTION — week-aware visibility
   Weeks 1-3: prominent. Weeks 4-7: compact retrospective. Weeks 8+:
   hidden unless something newsworthy fires (deferred — needs player
   performance data). Section numbering stays consistent: when Draft
   appears it's 03 and Departments becomes 04; otherwise Departments
   stays at 03.
───────────────────────────────────────────────────────────────── */

/** Does this league have a draft on record at all? Some leagues are
 *  imported or have none, and a Draft section for a league with no
 *  draft is a heading over nothing. */
const hasDraftData = computed(() => {
  const d = liveData.value?.draft ?? livePointsData.value?.draft
  return (d?.picks?.length ?? 0) > 0
})

/** The in-Issue draft SECTION is an early-season read — how the picks
 *  are aging — so it stays gated to the opening weeks. It also now
 *  requires the league to actually have a draft. */
const showDraftSection = computed(() => {
  const wk = issueWeek.value
  return wk >= 1 && wk <= 7 && hasDraftData.value
})

/** Points leagues show the draft whenever there is one, not only in
 *  the opening weeks. The category page treats it as an early-season
 *  "how the picks are aging" read, which needs a value model football
 *  does not have — so here it is a record of what happened, and a
 *  record stays true all season. */
/**
 * The draft section, below the fold.
 *
 * Hidden when the COVER is already the draft — which it is for the
 * whole preseason, by design, since the draft is the only thing that
 * has happened. Rendering both put the identical headline on the page
 * twice, once as the lead and once as section 03.
 */
/**
 * The assembled issue — preseason before a week has finished, weekly
 * after. `loadIssue` owns that choice so the page and present mode
 * cannot disagree about which issue a league is due.
 *
 * Null until it assembles, and null forever if the preseason
 * projections never land — the page renders without it either way.
 * Present mode builds its deck from this same object.
 */
const assembledIssue = ref<Issue | null>(null)
// The masthead sits in the layout, outside this view, and counted the
// issue its own way. Hand it the number this page prints, for the
// latest points issue only (the archive route already names its own).
watch(
  // As soon as the league's data lands, not when the issue finishes
  // assembling: waiting left the masthead on its own (wrong) count for
  // a second. pointsIssueNumber falls back to the same number.
  () => (livePointsData.value && !route.params.weekNumber ? pointsIssueNumber.value : null),
  (n) => issueStore.setPublishedIssueNumber(n),
  { immediate: true },
)
onUnmounted(() => issueStore.setPublishedIssueNumber(null))

// Tell the layout's masthead whether a game has been played, so it
// stops printing a publication date for an issue nobody published.
watch(
  livePointsData,
  (d) => {
    issueSeasonStarted.value = d ? hasPlayedGames(d) : undefined
  },
  { immediate: true },
)

/**
 * Assemble the issue from whatever is known right now.
 *
 * Called again when the lazily-fetched extras land — the projection
 * board and the head-to-head history arrive after first paint, and
 * the issue gets richer rather than the page waiting on them.
 */
async function rebuildIssue() {
  const data = livePointsData.value
  const record = strictLeagueRecord.value
  if (!data || !record) return
  assembledIssue.value = await assembleIssue({
    rules: await fetchLeagueRules(record.id),
    data,
    leagueName: record.league_name || data.leagueName,
    platform: record.platform,
    platformLeagueId: record.platform_league_id,
    fallbackPriorRank: projectionBoard.value
      ? (id: string) => projectionBoard.value?.get(id)
      : undefined,
    headToHead: headToHead.value ?? undefined,
    projectedStrength: projectionStrength.value
      ? (id: string) => projectionStrength.value?.get(id)
      : undefined,
    teamName: (id) => lookupTeam(id).name,
    team: (id) => {
      const t = lookupTeam(id)
      return {
        name: t.name,
        avatarUrl: t.avatarUrl,
        avatarColor: t.avatarColor,
        ownerInitials: t.ownerInitials,
      }
    },
  })
}

watch(
  [livePointsData, strictLeagueRecord],
  async ([data, record]) => {
    assembledIssue.value = null
    if (!data || !record) return
    await rebuildIssue()
  },
  { immediate: true },
)

/**
 * Draft night, until football makes it history.
 *
 * "Five running backs came off the board between picks 7 and 11" is
 * the story of the preseason and stale the moment a week has been
 * played — it was still running in week two on all three leagues,
 * under results that had superseded it. Once there are real games to
 * write about, the draft is an archive page, not a section.
 */
const showPointsDraft = computed(
  () =>
    !!livePointsData.value &&
    hasDraftData.value &&
    !pointsSeasonStarted.value &&
    pointsCover.value?.eyebrow !== 'The draft',
)

/** The few facts worth stating outright, each only when present. */
const pointsDraftFacts = computed(() => {
  const f = draftFacts.value
  if (!f) return []
  const out: { label: string; value: string }[] = [
    { label: 'Picks', value: `${f.totalPicks} over ${f.rounds} rounds` },
  ]
  const qb = f.firstAtPosition.find((x) => x.position === 'QB')
  if (qb) {
    out.push({ label: 'First quarterback', value: `${qb.playerName}, pick ${qb.pickOverall}` })
  }
  if (f.firstPick) {
    out.push({ label: 'Opening pick', value: `${f.firstPick.playerName}, ${lookupTeam(f.firstPick.draftedByTeamId).name}` })
  }
  const top = f.concentrations[0]
  if (top) {
    out.push({
      label: 'Loaded up',
      value: `${lookupTeam(top.teamId).name}, ${numberWord(top.count)} ${positionWord(top.position, top.count)}`,
    })
  }
  return out
})

const draftSectionNumber = computed(() => '03')
const departmentsSectionNumber = computed(() => showDraftSection.value ? '04' : '03')

/** Real facts about the draft that happened, from the pick list. */
const draftFacts = computed(() => {
  const d = liveData.value?.draft ?? livePointsData.value?.draft
  return buildDraftStoryFacts([...(d?.picks ?? [])])
})

const draftHeadline = computed(() => {
  // Points leagues get the story the picks actually support. The
  // category headline below promises a value read ("how the picks are
  // aging") that needs a projection model football does not have here.
  if (livePointsData.value) {
    const lede = draftLede(draftFacts.value, (id) => lookupTeam(id).name)
    if (lede) return lede
  }
  const wk = issueWeek.value
  if (wk <= 1) return `The draft, in the rearview.`
  if (wk <= 3) return `Three weeks in. How the picks are aging.`
  return `${wk} weeks later, the draft revisited.`
})

const draftBody = computed(() => {
  // Points body states what is in the data: size of the draft, where
  // each position first went. No steal/bust language — that is a value
  // judgement this path cannot support, and promising it and not
  // delivering is worse than not promising it.
  const facts = draftFacts.value
  if (livePointsData.value && facts) {
    const qb = facts.firstAtPosition.find((f) => f.position === 'QB')
    const parts = [
      `${facts.totalPicks} picks over ${facts.rounds} rounds.`,
    ]
    if (qb) {
      parts.push(`The first quarterback went at ${qb.pickOverall}, to ${lookupTeam(qb.teamId).name}.`)
    }
    const top = facts.concentrations[0]
    if (top) {
      parts.push(
        `${lookupTeam(top.teamId).name} finished with ` +
        `${numberWord(top.count)} ${positionWord(top.position, top.count)}.`,
      )
    }
    return parts.join(' ')
  }
  const wk = issueWeek.value
  if (wk <= 1) return `The week-one picture is starting to take shape. Best picks, the steal of the night, the early bust.`
  if (wk <= 3) return `Three weeks of evidence. Some picks are paying off; others aren't.`
  return `Enough sample size to see who's earned their draft slot and who hasn't.`
})

const draftLinkLabel = computed(() => {
  const wk = issueWeek.value
  if (wk <= 3) return `See the full draft board`
  return `Open the draft board`
})

/* ─────────────────────────────────────────────────────────────────
   CHRONICLES TEASE
   Multi-season insight. Hidden when this is the league's first
   season (no Chronicles data to pull from). For V0 the copy is
   league-agnostic; V1 pulls a real cross-season insight (e.g.
   "Two seasons ago, the cellar at L8 finished 3rd").
───────────────────────────────────────────────────────────────── */

const showChroniclesTease = computed(() => {
  const history = data.value.seasonHistory ?? []
  return history.length >= 1
})

const chroniclesTease = computed(() => {
  const history = data.value.seasonHistory ?? []
  if (history.length === 0) return null
  // Surface the most recent prior season's champion as the tease.
  // When the champion name is missing, skip the named sentence — the
  // fallback ("Last season's champion won it all in 2025") reads as
  // tautological and signals missing data to the reader.
  const sorted = [...history].sort((a, b) => b.year - a.year)
  const last = sorted[0]
  if (!last.championName) {
    return `Past champions, records, and dynasties live in Chronicles.`
  }
  return `${last.championName} won it all in ${last.year}. Past champions, records, and dynasties live in Chronicles.`
})

const cellarStanding = computed(() => {
  const sorted = [...data.value.standings].sort((a, b) => b.rank - a.rank)
  const last = sorted[0]
  if (!last) return null
  const lStreak = last.streak.type === 'L' ? last.streak.length : 0
  const cold = last.ownsCount === 0 || lStreak >= 4 || last.bleedingCount >= 5
  return cold ? last : null
})

const cellarTeam = computed(() => {
  const id = cellarStanding.value?.teamId
  return id ? lookupTeam(id) : null
})

/** Forward-looking stakes line for the cellar callout. Distance
 *  from the playoff cutline, framed as cat-record. Falls silent
 *  when the math isn't clean (no cutline known, or cutline team
 *  not in standings — should be rare). The cellar block was
 *  reading as pure observation before; this gives it consequence. */
const cellarStakes = computed<string | null>(() => {
  const last = cellarStanding.value
  if (!last) return null
  const cutoff = data.value.playoffCutoff
  if (!cutoff || cutoff <= 0) return null
  const sorted = [...data.value.standings].sort((a, b) => a.rank - b.rank)
  // The team currently on the playoff bubble (last in, first out).
  const cutlineTeam = sorted[cutoff - 1]
  if (!cutlineTeam) return null
  const winsBehind = cutlineTeam.catWins - last.catWins
  if (winsBehind <= 0) {
    // Cellar is somehow inside the cut — silence the stakes line.
    return null
  }
  // Weeks remaining drives the framing: late season = "math has run
  // out"; early-mid = required pace to climb.
  const endWeek = data.value.regularSeasonEndWeek
  const week = data.value.currentWeek
  const weeksLeft = endWeek != null ? Math.max(0, endWeek - week) : null
  if (winsBehind >= 30 || (weeksLeft != null && winsBehind > weeksLeft * 7)) {
    return `Mathematically out — the playoff math has closed.`
  }
  if (weeksLeft != null && weeksLeft <= 4) {
    return `${winsBehind} cats behind the playoff cutline with ${weeksLeft} ${weeksLeft === 1 ? 'week' : 'weeks'} left.`
  }
  return `${winsBehind} cats behind the playoff cutline.`
})

/* ─────────────────────────────────────────────────────────────────
   GAME OF THE WEEK + AROUND THE LEAGUE
   Pick the marquee matchup from the just-finished week's results.
   The marquee is the matchup with the highest absolute cat-margin
   (the most decisive result tends to be the story of the week).
   Around-the-league = every other matchup as a one-line capsule.
───────────────────────────────────────────────────────────────── */

interface GameOfTheWeek {
  matchupId: string
  winnerId: string
  loserId: string
  winnerCats: number
  loserCats: number
  summary: string
}

const previousMatchups = computed(() => data.value.matchupsPreviousWeek ?? [])

/** Standings rank lookup — the matchup payload doesn't carry ranks,
 *  but the editorial summary needs them to detect upsets ("the #8
 *  beat the #2") that are way more newsworthy than the raw margin. */
function rankOf(teamId: string): number | null {
  const s = data.value.standings.find((x) => x.teamId === teamId)
  return s ? s.rank : null
}

const gameOfTheWeek = computed<GameOfTheWeek | null>(() => {
  const finals = previousMatchups.value.filter((m) => m.status === 'final')
  if (finals.length === 0) return null
  // Score each final on a "newsworthiness" axis that mixes margin
  // and upset-magnitude — a #7 beating a #1 by 1 cat is a bigger
  // story than #1 beating #10 by 9. Sort by that, biggest first.
  const scored = finals.map((m) => {
    const homeWin = m.homeCatWins > m.awayCatWins
    const winnerId = homeWin ? m.homeTeamId : m.awayTeamId
    const loserId = homeWin ? m.awayTeamId : m.homeTeamId
    const margin = Math.abs(m.homeCatWins - m.awayCatWins)
    const winnerRank = rankOf(winnerId)
    const loserRank = rankOf(loserId)
    // Upset weight: how many spots higher is the loser than the
    // winner. Positive = upset; 0 or negative = chalk.
    const upsetSpread =
      winnerRank != null && loserRank != null ? winnerRank - loserRank : 0
    // Score: margin + 2x upset weight (when positive). Pure chalk
    // blowouts still surface; pure upsets surface too.
    const score = margin + (upsetSpread > 0 ? upsetSpread * 2 : 0)
    return { m, winnerId, loserId, margin, upsetSpread, score }
  })
  scored.sort((a, b) => b.score - a.score)
  const top = scored[0]
  const m = top.m
  const homeWin = m.homeCatWins > m.awayCatWins
  const winnerCats = homeWin ? m.homeCatWins : m.awayCatWins
  const loserCats = homeWin ? m.awayCatWins : m.homeCatWins
  const margin = top.margin
  const winnerName = stripEmoji(lookupTeam(top.winnerId).name)
  const loserName = stripEmoji(lookupTeam(top.loserId).name)
  const winnerRank = rankOf(top.winnerId)
  const loserRank = rankOf(top.loserId)

  // Pick a lede. Upset takes priority — a top-half team losing to a
  // bottom-half team is the story of the week even when the margin
  // is modest. Otherwise the lede is margin-driven, same shape as
  // before but with sharper copy.
  let lede: string
  if (top.upsetSpread >= 4) {
    // Clear upset — name the rank story explicitly.
    lede = `${winnerName}, the #${winnerRank}, took down the #${loserRank} ${loserName} ${winnerCats}-${loserCats}.`
  } else if (margin >= 7) {
    lede = `${winnerName} swept the week from ${loserName}, ${winnerCats}-${loserCats}.`
  } else if (margin >= 4) {
    lede = `${winnerName} handled ${loserName} across the categories, ${winnerCats}-${loserCats}.`
  } else if (margin === 1) {
    lede = `${winnerName} edged ${loserName} by a single cat, ${winnerCats}-${loserCats}.`
  } else {
    lede = `${winnerName} took the week from ${loserName}, ${winnerCats}-${loserCats}.`
  }

  // Stakes — a second sentence that names the consequence. We don't
  // have real "after this week" standings deltas in V0, so we lean
  // on shape: the size of the margin/upset and the current standings
  // position. Keeps it honest without fabricating numbers.
  // Half-line: in an N-team league, the boundary is N/2. A team is
  // "top-half" if rank ≤ half, "bottom-half" otherwise. The
  // "top-half lost to bottom-half" phrasing only fires when the
  // loser is clearly above and the winner clearly below; the #6
  // losing to #11 in a 12-team league reads as borderline, not
  // cross-half, so we use numeric framing there instead.
  const teamCount = data.value.teams.length || 12
  const half = teamCount / 2
  const isClearCrossHalfUpset =
    winnerRank != null && loserRank != null &&
    loserRank <= half - 0.5 && winnerRank >= half + 1.5

  let stakes = ''
  if (isClearCrossHalfUpset) {
    stakes = `A top-half name lost to a bottom-half one — the kind of result that bends the standings.`
  } else if (top.upsetSpread >= 4) {
    stakes = `The #${loserRank} falling to the #${winnerRank} reorders the middle of the ladder.`
  } else if (margin >= 7) {
    stakes = `The kind of margin that reshapes the standings.`
  } else if (margin >= 4 && winnerRank != null && winnerRank <= 3) {
    stakes = `Statement work from a contender.`
  } else if (margin === 1) {
    stakes = `Decided by the last cat to fall.`
  }

  const summary = stakes ? `${lede} ${stakes}` : lede

  return {
    matchupId: m.id,
    winnerId: top.winnerId,
    loserId: top.loserId,
    winnerCats,
    loserCats,
    summary,
  }
})

const aroundTheLeague = computed(() => {
  const marqueeId = gameOfTheWeek.value?.matchupId
  return previousMatchups.value
    .filter((m) => m.status === 'final' && m.id !== marqueeId)
    .map((m) => {
      const homeWin = m.homeCatWins > m.awayCatWins
      return {
        id: m.id,
        winnerId: homeWin ? m.homeTeamId : m.awayTeamId,
        loserId: homeWin ? m.awayTeamId : m.homeTeamId,
        winnerCats: homeWin ? m.homeCatWins : m.awayCatWins,
        loserCats: homeWin ? m.awayCatWins : m.homeCatWins,
      }
    })
    .sort((a, b) => (b.winnerCats - b.loserCats) - (a.winnerCats - a.loserCats))
    .slice(0, 5)
})

/** Closest call — the tightest non-marquee result. Surfaces a
 *  second narrative beat under Matchups (e.g. "Decided by 1 cat:
 *  Goof Juice over SVT") that the descending Around-the-League
 *  sort would otherwise bury or omit when there are 6+ matchups.
 *  Suppressed when the marquee was already the tightest. */
interface CloseCall {
  winnerId: string
  loserId: string
  winnerCats: number
  loserCats: number
}
const closestCall = computed<CloseCall | null>(() => {
  const marqueeId = gameOfTheWeek.value?.matchupId
  const finals = previousMatchups.value.filter(
    (m) => m.status === 'final' && m.id !== marqueeId,
  )
  if (finals.length === 0) return null
  const sorted = [...finals].sort((a, b) => {
    const ma = Math.abs(a.homeCatWins - a.awayCatWins)
    const mb = Math.abs(b.homeCatWins - b.awayCatWins)
    return ma - mb
  })
  const tightest = sorted[0]
  const margin = Math.abs(tightest.homeCatWins - tightest.awayCatWins)
  // Only show the callout when the margin actually is close. A 3-cat
  // gap doesn't read as "close call" — that's a normal matchup.
  if (margin > 2) return null
  const homeWin = tightest.homeCatWins > tightest.awayCatWins
  return {
    winnerId: homeWin ? tightest.homeTeamId : tightest.awayTeamId,
    loserId: homeWin ? tightest.awayTeamId : tightest.homeTeamId,
    winnerCats: homeWin ? tightest.homeCatWins : tightest.awayCatWins,
    loserCats: homeWin ? tightest.awayCatWins : tightest.homeCatWins,
  }
})

/* ─────────────────────────────────────────────────────────────────
   DEPARTMENTS — quick-reads pool + rotation.
   The PR pipeline contributes 4 fixed pills (TIGHTEST RACE, BIGGEST
   JUMP, LONGEST FALL, LONGEST STREAK). Showing the same 4 every
   week kills the magazine's variety, so we mix in 3 additional
   pills computed here (BLOWOUT, CAT KING, WEEK SWEEPER) and
   deterministically pick 4 of 7 per (leagueId, week) — the same
   reader sees the same mix every visit, different weeks rotate.
───────────────────────────────────────────────────────────────── */

interface DepartmentCard {
  /** Used as the rotation hash key — kept stable across weeks for
   *  the same kind so the seed picks correctly. */
  key: string
  label: string
  value: string
}

/** BLOWOUT — biggest single-matchup margin from the just-finished
 *  week. Suppressed when the margin is small (≤ 3 cats) so we
 *  don't claim a "blowout" that wasn't. */
const blowoutCard = computed<DepartmentCard | null>(() => {
  const finals = previousMatchups.value.filter((m) => m.status === 'final')
  if (finals.length === 0) return null
  const sorted = [...finals].sort((a, b) => {
    const ma = Math.abs(a.homeCatWins - a.awayCatWins)
    const mb = Math.abs(b.homeCatWins - b.awayCatWins)
    return mb - ma
  })
  const m = sorted[0]
  const margin = Math.abs(m.homeCatWins - m.awayCatWins)
  if (margin <= 3) return null
  const homeWin = m.homeCatWins > m.awayCatWins
  const winnerName = stripEmoji(
    lookupTeam(homeWin ? m.homeTeamId : m.awayTeamId).name,
  )
  const loserName = stripEmoji(
    lookupTeam(homeWin ? m.awayTeamId : m.homeTeamId).name,
  )
  return {
    key: 'blowout',
    label: 'Blowout of the week',
    value: `${winnerName} over ${loserName} by ${margin} cats.`,
  }
})

/** CAT KING — team owning (top-3 in) the most categories. The
 *  flip side of the cellar's "trailing in N categories" — names
 *  the most well-rounded roster in the league. */
const catKingCard = computed<DepartmentCard | null>(() => {
  const sorted = [...data.value.standings].sort(
    (a, b) => b.ownsCount - a.ownsCount,
  )
  const top = sorted[0]
  if (!top || top.ownsCount === 0) return null
  // Suppress when it's a tie at the top (no clear king).
  if (sorted[1] && sorted[1].ownsCount === top.ownsCount) return null
  const name = stripEmoji(lookupTeam(top.teamId).name)
  return {
    key: 'cat-king',
    label: 'Cat king',
    value: `${name} owns ${top.ownsCount} categories.`,
  }
})

/** WEEK SWEEPER — team that won the most cats across their
 *  matchup this week. Not the same as LONGEST STREAK (season-long)
 *  or BLOWOUT (margin) — this is "best single-week performance." */
const weekSweeperCard = computed<DepartmentCard | null>(() => {
  const finals = previousMatchups.value.filter((m) => m.status === 'final')
  if (finals.length === 0) return null
  let best: { teamId: string; cats: number } | null = null
  for (const m of finals) {
    if (m.homeCatWins > (best?.cats ?? -1)) {
      best = { teamId: m.homeTeamId, cats: m.homeCatWins }
    }
    if (m.awayCatWins > (best?.cats ?? -1)) {
      best = { teamId: m.awayTeamId, cats: m.awayCatWins }
    }
  }
  if (!best) return null
  // Need a meaningful single-week haul — 5 cats out of 11 isn't a
  // "week sweep." Threshold scales loosely with category count.
  const catCount = data.value.categories.length || 11
  if (best.cats < Math.ceil(catCount * 0.7)) return null
  const name = stripEmoji(lookupTeam(best.teamId).name)
  return {
    key: 'week-sweeper',
    label: 'Week sweeper',
    value: `${name} took ${best.cats} of ${catCount} cats this week.`,
  }
})

/** Combined pool — PR's 4 fixed pills + the up-to-3 extras
 *  computed above. Extras that don't fire (returned null) drop
 *  out, so the pool sometimes has fewer than 7. */
const departmentCardsPool = computed<DepartmentCard[]>(() => {
  const pillsFromPR: DepartmentCard[] = livePR.value.quickReads.map(
    (q, i) => ({ key: `pr-${q.label.toLowerCase().replace(/\s+/g, '-')}-${i}`, label: q.label, value: q.value }),
  )
  const extras = [
    blowoutCard.value,
    catKingCard.value,
    weekSweeperCard.value,
  ].filter((c): c is DepartmentCard => c !== null)
  return [...pillsFromPR, ...extras]
})

/** Seed-based rotation — the same (leagueId, week) always produces
 *  the same 4 cards, so a reader who refreshes sees consistency.
 *  Different weeks rotate the pool. When the pool has ≤4 entries
 *  we just show all of them. */
function hashSeed(s: string): number {
  let h = 5381
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h) ^ s.charCodeAt(i)
    h |= 0
  }
  return Math.abs(h)
}

const displayedDepartmentCards = computed<DepartmentCard[]>(() => {
  const pool = departmentCardsPool.value
  if (pool.length <= 4) return pool
  // Always include the PR-pipeline pills the editorial team
  // committed to (tightest race, etc.) — those are the anchor.
  // Then rotate the extras into the remaining slots.
  const anchored: DepartmentCard[] = []
  const rotatable: DepartmentCard[] = []
  for (const c of pool) {
    if (c.key.startsWith('pr-')) anchored.push(c)
    else rotatable.push(c)
  }
  // If anchored is already ≥4, take the first 4.
  if (anchored.length >= 4) return anchored.slice(0, 4)
  const slotsLeft = 4 - anchored.length
  if (rotatable.length <= slotsLeft) return [...anchored, ...rotatable]
  const seed = hashSeed(
    `${data.value.leagueId}:${issueWeek.value}`,
  )
  // Pick `slotsLeft` distinct rotatable cards using the seed as a
  // start index. Deterministic, repeatable.
  const picked: DepartmentCard[] = []
  for (let i = 0; i < slotsLeft; i++) {
    picked.push(rotatable[(seed + i) % rotatable.length])
  }
  return [...anchored, ...picked]
})

/* ─────────────────────────────────────────────────────────────────
   LOOKUPS
───────────────────────────────────────────────────────────────── */

function lookupTeam(teamId: string) {
  const t = liveData.value?.teams.find((x) => x.id === teamId)
  if (t) return t
  // Points leagues carry their teams on `livePointsData`. Without this
  // the lookup falls through to the FIXTURE team table, and Sleeper
  // roster ids are plain "1".."12" — so a real football league would
  // print demo team names on its own issue. (BeatFeedView already does
  // this; this view was missed.)
  const p = livePointsData.value?.teams.find((x) => x.id === teamId)
  if (p) return p
  try {
    if (livePointsData.value) throw new Error('live points league')
    return getTeam(teamId)
  } catch {
    return {
      id: teamId,
      name: `Team ${teamId}`,
      ownerName: `Manager ${teamId}`,
      ownerInitials: teamId.slice(0, 2).toUpperCase(),
      avatarUrl: undefined,
      avatarColor: 'oklch(0.62 0.18 200), oklch(0.42 0.18 220)',
      isMyTeam: false,
    }
  }
}

function stripEmoji(name: string): string {
  return stripEmojiForEditorial(name) || name
}

/* ─────────────────────────────────────────────────────────────────
   LIVE DATA HYDRATION
───────────────────────────────────────────────────────────────── */

/**
 * Which load is the current one.
 *
 * Every path through loadIssue awaits the network, so two can be in
 * flight at once — a league switch starts a second before the first has
 * come back. Without this the slower one wins whenever it happens to
 * finish last, and the page renders the league you just navigated away
 * from. Symptom: switching leagues shows the previous league's issue
 * until you leave the tab and come back, which remounts and re-runs it.
 */
let loadSeq = 0

async function loadIssue() {
  const token = ++loadSeq
  /** True once a newer load has started — this one must not write. */
  const superseded = () => token !== loadSeq

  if (isStrictLiveMode.value) {
    // Resolve by id, not by emptiness: a league connected moments ago
    // is absent from an already-populated store.
    await leaguesStore.ensureLeagueLoaded(
      typeof route.params.leagueId === 'string' ? route.params.leagueId : undefined,
    )
  }

  // Reset prior render state — when navigating between issues the
  // component instance is reused, so stale liveData would otherwise
  // leak from the previous issue into the new one (the bug behind
  // "Issue 9 shows Issue 10 standings").
  liveData.value = null
  liveError.value = null
  unsupportedFormat.value = null
  unsupportedLeagueName.value = null
  livePointsData.value = null
  livePointsEditorial.value = null

  const id = liveLeagueId.value
  const platform = livePlatform.value
  if (!id || (platform !== 'sleeper' && platform !== 'espn' && platform !== 'yahoo')) {
    // In strict live mode, an unresolved league record would leave
    // the loading guard spinning forever. Surface that as an error so
    // the user can refresh or reconnect, rather than silently masking
    // it with fixture content.
    if (isStrictLiveMode.value) {
      liveError.value =
        'This league couldn\'t be resolved. Try refreshing, or reconnect it from the home page.'
    }
    return
  }

  liveLoading.value = true
  liveError.value = null
  const leagueRowId =
    typeof route.params.leagueId === 'string' ? route.params.leagueId : undefined
  // Parse the archive route param. When set to a finite week ≥ 1
  // and STRICTLY past the current "latest" (resolved after the
  // adapter runs), we try the snapshot read first.
  const weekParam = route.params.weekNumber
  const archivedWeek =
    typeof weekParam === 'string' && parseInt(weekParam, 10) >= 1
      ? parseInt(weekParam, 10)
      : null
  const cachedSeason = parseSeasonYearFromLeague()

  try {
    // ─── Archive read path ──────────────────────────────────────
    // If the URL specifies a past week, try the snapshot first.
    // When it exists we render entirely from the snapshot and skip
    // the adapter — that's the whole point of the archive: a
    // frozen artifact, not a relabel of live data.
    if (archivedWeek != null && leagueRowId && cachedSeason != null) {
      const snap = await readIssueSnapshot(
        leagueRowId,
        cachedSeason,
        archivedWeek,
      )
      if (snap) {
        // Trust assessment. Two signals can make us trust the
        // snapshot for navigation:
        //  - looksLikeLive: snap.data.currentWeek > archivedWeek+1
        //    (post-fix snapshots persist the LIVE currentWeek).
        //  - cachedSaysLater: the cached league row's current_week
        //    is past archivedWeek+1 (independent confirmation that
        //    a later issue exists, even if the snapshot's metadata
        //    is stale).
        // When neither holds, the snapshot could either be (a) a
        // legitimate just-published archive (no forward arrow
        // correct) or (b) a pre-fix stale archive masking a
        // forward arrow that should exist. We can't tell from
        // metadata alone — fall through to the live adapter path,
        // which will re-synth and rewrite the snapshot with the
        // correct currentWeek. One slow load per stale snapshot,
        // then fast forever after.
        const looksLikeLive = snap.data.currentWeek > archivedWeek + 1
        const cachedLiveWeek =
          strictLeagueRecord.value?.settings?.current_week
        const cachedSaysLater =
          typeof cachedLiveWeek === 'number' &&
          cachedLiveWeek > archivedWeek + 1
        const trustSnapshot = looksLikeLive || cachedSaysLater

        if (trustSnapshot) {
          // For rendering: force currentWeek to the synthetic
          // "weekN + 1" value. The editorial pipeline (cover body,
          // PR commentary) uses `currentWeek - 1` to label the
          // week just played. Post-fix snapshots store the LIVE
          // currentWeek so navigation knows where "latest" sits;
          // without this override the cover body for Issue 9
          // would read "Week 10" instead of "Week 9".
          if (superseded()) return
          liveData.value = { ...snap.data, currentWeek: archivedWeek + 1 }
          const historyYears = (snap.data.seasonHistory ?? [])
            .map((s) => s.year)
            .filter((y): y is number => Number.isFinite(y))
          const foundedFromHistory = historyYears.length > 0
            ? Math.min(snap.data.currentSeason, ...historyYears)
            : snap.data.currentSeason
          const storeWeek = looksLikeLive
            ? snap.data.currentWeek
            : (cachedLiveWeek as number) // cachedSaysLater branch
          issueStore.setIssue({
            currentWeek: storeWeek,
            currentSeason: snap.data.currentSeason,
            regularSeasonEndWeek: snap.data.regularSeasonEndWeek,
            seasonStage: deriveSeasonStage(storeWeek, snap.data.regularSeasonEndWeek),
            leagueFoundedSeason: foundedFromHistory,
            lastUpdated: snap.publishedAt,
          })
          liveLoading.value = false
          return
        }
        // Snapshot exists but we can't trust its navigation
        // metadata — drop through to the live adapter, which will
        // overwrite the stale row.
      }
      // Snapshot miss — we'll fall through to the adapter so we can
      // (a) decide whether this archived week is actually too old to
      // recover, or (b) just use live data when archivedWeek happens
      // to equal currentWeek - 1 (the latest published).
    }

    // ─── Live adapter path ─────────────────────────────────────
    const opts = {
      userIdentity: collectUserIdentity(),
      leagueRowId,
      // ESPN's API is sport-segmented; without this a football league
      // is fetched from the baseball endpoint and returns nothing.
      sport: espnSportFor(leagueRowId, leaguesStore.leagues),
    }
    const adapted =
      platform === 'espn'
        ? await espnLeagueToCategoryData(id, opts)
        : platform === 'yahoo'
        ? await yahooLeagueToCategoryData(id, opts)
        : await sleeperLeagueToCategoryData(id, opts)

    // Format gate.
    //   h2h-category → render the magazine spread (existing path)
    //   h2h-points   → render the points-mode spread (Phase 1.6
    //                  graduates The Issue for points leagues)
    //   anything else → UnsupportedFormatPanel
    if (adapted.format === 'h2h-points') {
      if (superseded()) return
      livePointsData.value = adapted
      livePointsEditorial.value = renderPointsMatchupsPage(adapted)
      // The masthead waits on this store. The category path below fills
      // it; the points path never did, so a points league opened from a
      // link had no masthead at all (it only appeared when an earlier
      // page had left a week behind, and then it was that page's week).
      issueStore.setIssue({
        currentWeek: adapted.currentWeek,
        currentSeason: adapted.currentSeason,
        regularSeasonEndWeek: adapted.regularSeasonEndWeek,
        seasonStage: deriveSeasonStage(adapted.currentWeek, adapted.regularSeasonEndWeek),
        leagueFoundedSeason: Math.min(
          adapted.currentSeason,
          ...(adapted.seasonHistory ?? []).map((h) => h.year).filter((y) => Number.isFinite(y)),
        ),
        lastUpdated: new Date(),
      })
      // Fire and forget: the desk fills in a beat later, and the page
      // never waits on the projections payload.
      void hydrateLiveProjections()
      void hydrateHeadToHead()
      if (leagueRowId && adapted.leagueName) {
        void leaguesStore.maybeBackfillLeagueName(leagueRowId, adapted.leagueName)
      }
      return
    }
    // Positive check on the format we CAN render: with points handled
    // above, `!== 'h2h-category'` narrows to never today and would
    // silently fall through if a third format joined the union.
    const adaptedFormat = (adapted as { format: string }).format
    if (adaptedFormat !== 'h2h-category') {
      unsupportedFormat.value = adaptedFormat
      unsupportedLeagueName.value = adapted.leagueName
      if (leagueRowId && adapted.leagueName) {
        void leaguesStore.maybeBackfillLeagueName(leagueRowId, adapted.leagueName)
      }
      return
    }

    // Archived week deeper than the just-published one: no snapshot
    // exists, but we may still be able to reconstruct it from the
    // adapter's per-week match history. Try synthesis first; only
    // surface "isn't archived yet" when the data we'd need is gone.
    if (
      archivedWeek != null &&
      archivedWeek < adapted.currentWeek - 1
    ) {
      if (canSynthesizeIssue(adapted, archivedWeek)) {
        const synth = synthesizeIssue(adapted, archivedWeek)
        if (synth) {
          if (superseded()) return
          liveData.value = synth
          // Publish the LIVE adapter's currentWeek to the store —
          // NOT the synth's synthetic `weekN + 1`. The synth value
          // would make `latestIssueNumber` resolve to the very
          // archive being viewed and hide the forward arrow. The
          // masthead is route-aware (uses URL `:weekNumber` when
          // archive routes), so it still renders the right "ISSUE N"
          // label; the store just needs to know the real latest.
          const historyYears = (adapted.seasonHistory ?? [])
            .map((s) => s.year)
            .filter((y): y is number => Number.isFinite(y))
          const foundedFromHistory = historyYears.length > 0
            ? Math.min(adapted.currentSeason, ...historyYears)
            : adapted.currentSeason
          issueStore.setIssue({
            currentWeek: adapted.currentWeek,
            currentSeason: adapted.currentSeason,
            regularSeasonEndWeek: adapted.regularSeasonEndWeek,
            seasonStage: deriveSeasonStage(adapted.currentWeek, adapted.regularSeasonEndWeek),
            leagueFoundedSeason: foundedFromHistory,
            lastUpdated: new Date(),
          })
          // Persist the reconstruction so the next reader skips
          // synthesis altogether. Idempotent — wins the race only
          // on the first save.
          //
          // IMPORTANT: override the synth's currentWeek with the
          // LIVE adapter value before writing. synth.currentWeek
          // is the synthetic "weekN + 1" used for in-memory render
          // math; persisting it would clobber navigation — the
          // next reader would resolve "latest issue" to the very
          // archive being viewed and hide the forward arrow. The
          // editorial pipeline still renders correctly on read
          // because the reader patches currentWeek back to the
          // synthetic value before assigning to liveData.
          if (leagueRowId) {
            void writeIssueSnapshot(
              leagueRowId,
              synth.currentSeason,
              archivedWeek,
              { ...synth, currentWeek: adapted.currentWeek },
            )
          }
          liveLoading.value = false
          return
        }
      }
      liveError.value = `Issue ${archivedWeek} can't be reconstructed — the platform no longer exposes the per-week match data we'd need.`
      liveLoading.value = false
      return
    }

    if (superseded()) return
    liveData.value = adapted
    // Backfill a stale ESPN placeholder league_name once the real
    // name resolves. No-op for Yahoo / Sleeper / already-named ESPN
    // rows; the leaguesStore.maybeBackfillLeagueName guard enforces
    // strict pattern matching. Fire-and-forget — UI updates
    // reactively when the row does.
    if (leagueRowId && adapted.leagueName) {
      void leaguesStore.maybeBackfillLeagueName(leagueRowId, adapted.leagueName)
    }
    // Founded year — prefer the platform-API truth from seasonHistory
    // over the conservative connected-leagues estimate. The latter
    // reports Vol. 1 for every league whose prior seasons the user
    // never connected to TLB as separate rows; the former knows about
    // every season the platform records, so it's the better anchor
    // when present.
    const historyYears = (adapted.seasonHistory ?? [])
      .map((s) => s.year)
      .filter((y): y is number => Number.isFinite(y))
    const foundedFromHistory = historyYears.length > 0
      ? Math.min(adapted.currentSeason, ...historyYears)
      : adapted.currentSeason
    issueStore.setIssue({
      currentWeek: adapted.currentWeek,
      currentSeason: adapted.currentSeason,
      regularSeasonEndWeek: adapted.regularSeasonEndWeek,
      seasonStage: deriveSeasonStage(adapted.currentWeek, adapted.regularSeasonEndWeek),
      leagueFoundedSeason: foundedFromHistory,
      lastUpdated: new Date(),
    })

    // ─── Snapshot write — lazy, fire-and-forget ────────────────
    // The just-published issue (currentWeek - 1) is the canonical
    // freeze target. We DO NOT write the raw adapter data — that
    // payload reflects whatever standings looked like at write
    // time, which can include partial results from the in-progress
    // week. Instead we synthesize from match history so the
    // snapshot is always exactly end-of-week-N. The writer upserts
    // by (league, year, week), so any stale snapshot from earlier
    // code paths gets self-healed on the next visit.
    if (leagueRowId && adapted.currentWeek >= 2) {
      const justPublishedWeek = adapted.currentWeek - 1
      if (canSynthesizeIssue(adapted, justPublishedWeek)) {
        const frozen = synthesizeIssue(adapted, justPublishedWeek)
        if (frozen) {
          // Same currentWeek override as the synth render path:
          // persist the LIVE currentWeek so future readers know
          // where "latest" sits. The reader patches it back to the
          // synthetic value at render time so editorial copy stays
          // anchored to the archived week.
          void writeIssueSnapshot(
            leagueRowId,
            frozen.currentSeason,
            justPublishedWeek,
            { ...frozen, currentWeek: adapted.currentWeek },
          )
        }
      }
    }
  } catch (err) {
    const label =
      platform === 'espn' ? 'ESPN' : platform === 'yahoo' ? 'Yahoo' : 'Sleeper'
    if (superseded()) return
    liveError.value = (err as Error).message || `Failed to load ${label} league data.`
  } finally {
    // Only the newest load owns the spinner; an older one finishing
    // must not clear it while the current one is still working.
    if (!superseded()) liveLoading.value = false
  }
}

onMounted(() => {
  void loadIssue()
})

// Re-load whenever the URL names a different issue OR a different
// LEAGUE. IssueView is the same component on all of those URLs, so the
// instance is reused and onMounted does NOT fire again.
//
// This originally watched only the week number, which covered archive
// navigation (Issue 10 → ◀ Issue 9) and missed the far more common
// case: switching leagues. `/leagues/A/the-issue` → `/leagues/B/the-issue`
// changes neither the component nor the week, so nothing re-ran and
// league B's page rendered league A's issue until you navigated to
// another tab and back.
watch(
  () => [route.params.leagueId, route.params.weekNumber] as const,
  (next, prev) => {
    if (next[0] === prev?.[0] && next[1] === prev?.[1]) return
    void loadIssue()
  },
)

/** Cached league row season — for the archive read path before the
 *  adapter runs (snapshot key needs (leagueId, year, week)). */
function parseSeasonYearFromLeague(): number | null {
  const league = strictLeagueRecord.value
  if (!league) return null
  const raw = league.season
  if (typeof raw === 'number') return raw
  if (typeof raw === 'string') {
    const n = parseInt(raw, 10)
    if (Number.isFinite(n)) return n
  }
  return null
}

function collectUserIdentity() {
  try {
    const platformsStore = usePlatformsStore()
    return {
      sleeperUserId: platformsStore.getConnection('sleeper')?.platform_user_id ?? undefined,
      yahooGuid: platformsStore.getConnection('yahoo')?.platform_user_id ?? undefined,
      espnSwid: platformsStore.getEspnCredentials()?.swid ?? undefined,
    }
  } catch {
    return {}
  }
}
</script>

<style scoped>
/* Points draft section. */
.points-draft-facts {
  list-style: none;
  margin: 0 0 20px;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px;
}
.points-draft-fact {
  padding: 16px 18px;
  border-radius: 12px;
  border: 1px solid oklch(0.20 0.015 90);
  background: oklch(0.09 0.014 90 / 0.6);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.points-draft-fact-label {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: oklch(0.55 0.010 90);
}
.points-draft-fact-value {
  font-size: 1.02rem;
  font-weight: 600;
  color: oklch(0.95 0.005 90);
}
.points-draft-actions { display: flex; flex-wrap: wrap; gap: 18px; align-items: center; }
.points-draft-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.84rem;
  font-weight: 800;
  letter-spacing: 0.10em;
  text-transform: uppercase;
  color: oklch(0.78 0.18 92);
  text-decoration: none;
}
.points-draft-link:hover { text-decoration: underline; }
/* Must come AFTER `.points-draft-link`: same specificity, so source
   order decides the colour. Defined before it, the base rule's gold
   text won and the label went gold-on-gold — invisible. */
.points-draft-link-primary {
  padding: 10px 18px;
  border-radius: 999px;
  background: oklch(0.78 0.18 92);
  color: oklch(0.12 0.012 90);
}
.points-draft-link-primary:hover {
  text-decoration: none;
  filter: brightness(1.06);
}
.issue {
  display: flex;
  flex-direction: column;
  gap: 40px;
  font-family: 'Barlow', sans-serif;
  color: var(--ink-1);
  /* Zero top padding — the layout already provides space under the
     masthead strip, and the issue-masthead block's own margins handle
     the editorial breathing room. The previous 24px was double-spacing
     and pushed the cover hero significantly below the fold. */
  padding: 0 0 80px;
}

/* ─── SECTION REVEAL STAGGER ──────────────────────────────────── */
/* Once the loading guard releases, direct children stagger in so the
   magazine assembles rather than slamming on screen. Skips the
   loading guard (which has its own entrance via the glow). */
.issue > *:not(.issue-loading) {
  animation: issue-section-in 360ms cubic-bezier(0.23, 1, 0.32, 1) both;
}
.issue > *:not(.issue-loading):nth-child(1) { animation-delay: 0ms; }
.issue > *:not(.issue-loading):nth-child(2) { animation-delay: 60ms; }
.issue > *:not(.issue-loading):nth-child(3) { animation-delay: 120ms; }
.issue > *:not(.issue-loading):nth-child(4) { animation-delay: 180ms; }
.issue > *:not(.issue-loading):nth-child(5) { animation-delay: 240ms; }
.issue > *:not(.issue-loading):nth-child(n+6) { animation-delay: 300ms; }
@keyframes issue-section-in {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}
@media (prefers-reduced-motion: reduce) {
  .issue > *:not(.issue-loading) { animation: none; }
}

/* ─── LOADING STATE ───────────────────────────────────────────── */
.issue-loading {
  position: relative;
  min-height: 70vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 80px 24px;
  /* Soft brand glow — radial pink wash + bottom yellow wash so the
     screen has atmosphere, not just text on void. Pulses gently so
     the user reads it as "alive, working" rather than frozen. */
  background:
    radial-gradient(
      ellipse 600px 400px at 50% 35%,
      oklch(0.66 0.22 0 / 0.10),
      transparent 70%
    ),
    radial-gradient(
      ellipse 700px 400px at 50% 95%,
      oklch(0.78 0.18 92 / 0.06),
      transparent 70%
    );
  animation: issue-loading-glow 4s ease-in-out infinite alternate;
}
@keyframes issue-loading-glow {
  0%   { opacity: 0.85; }
  100% { opacity: 1.00; }
}
/* Indeterminate progress bar — fixed to the viewport top so it
   sits above the layout's masthead and reads as the universal
   "things are happening" signal. */
.issue-loading-bar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: oklch(0.18 0.015 90);
  overflow: hidden;
  z-index: 100;
  pointer-events: none;
}
.issue-loading-bar-fill {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  width: 40%;
  background: linear-gradient(
    90deg,
    transparent 0%,
    var(--accent-primary) 50%,
    transparent 100%
  );
  animation: issue-loading-slide 1.4s cubic-bezier(0.65, 0, 0.35, 1) infinite;
}
@keyframes issue-loading-slide {
  0%   { transform: translateX(-100%); }
  100% { transform: translateX(350%); }
}
.issue-loading-stage {
  max-width: 560px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0;
}
/* Outer wrapper: drop-shadow only. */
.issue-loading-logo-shadow {
  margin: 0 0 28px;
  filter: drop-shadow(0 12px 32px oklch(0 0 0 / 0.45));
}
/* Inner wrapper: perspective so the rotateY reads as 3D depth
   (without perspective the rotation looks like a horizontal
   squash). The IMG inside carries the wobble animation. */
.issue-loading-logo {
  position: relative;
  width: 88px;
  height: 88px;
  perspective: 800px;
}
.issue-loading-logo img {
  width: 100%;
  height: 100%;
  display: block;
  border-radius: 18px;
  animation:
    issue-loading-logo-in 320ms cubic-bezier(0.23, 1, 0.32, 1) both,
    issue-loading-spin 2.4s cubic-bezier(0.65, 0, 0.35, 1) infinite 320ms;
}
@keyframes issue-loading-logo-in {
  0%   { opacity: 0; transform: scale(0.85); }
  100% { opacity: 1; transform: scale(1); }
}
/* Wobble: -50° → +50° → -50°. Never crosses ±90°, so the back side
   is never visible. Reads as a 3D swinging-sign motion ("alive,
   loading") while keeping "TLB" upright every frame. */
@keyframes issue-loading-spin {
  0%, 100% { transform: rotateY(-50deg); }
  50%      { transform: rotateY( 50deg); }
}
.issue-loading-title {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 900;
  font-size: clamp(1.8rem, 3.4vw, 2.6rem);
  line-height: 1.05;
  letter-spacing: -0.014em;
  color: var(--ink-1);
  margin: 0 0 10px;
  animation: issue-loading-text-in 360ms cubic-bezier(0.23, 1, 0.32, 1) 320ms both;
}
.issue-loading-sub {
  font-size: 1rem;
  line-height: 1.5;
  color: var(--ink-3);
  margin: 0;
  max-width: 42ch;
  animation: issue-loading-text-in 360ms cubic-bezier(0.23, 1, 0.32, 1) 400ms both;
}
@keyframes issue-loading-text-in {
  from { opacity: 0; transform: translateY(4px); }
  to   { opacity: 1; transform: translateY(0); }
}

/* ─── MASTHEAD ────────────────────────────────────────────────── */
.issue-masthead {
  max-width: 720px;
}
.issue-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--accent-secondary);
  margin: 0 0 10px;
}
.issue-eyebrow-bar {
  width: 24px;
  height: 1px;
  background: var(--accent-secondary);
}
.issue-title {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 900;
  font-size: clamp(1.8rem, 4vw, 2.8rem);
  line-height: 0.96;
  letter-spacing: -0.012em;
  color: var(--ink-1);
  margin: 0 0 8px;
}
.issue-title-meta {
  display: inline-block;
  font-weight: 600;
  font-size: 0.62em;
  color: var(--ink-2);
  letter-spacing: 0;
  /* Manual baseline lift so the small meta optically aligns with the
     cap-height of "Issue N", not the descender baseline. Without this
     the meta sat slightly low against the big title text. */
  vertical-align: 0.32em;
}
.issue-sub {
  font-size: 1rem;
  line-height: 1.45;
  color: var(--ink-2);
  margin: 0;
  max-width: 62ch;
}

/* ─── COVER ───────────────────────────────────────────────────── */
.cover {
  display: grid;
  /* Slightly more weight on the copy column — the portrait used to
     dominate, pushing the TOC and PR section #1 below the fold on
     standard desktops. Shifting the ratio + capping the portrait
     surfaces the lede inside the first viewport. */
  grid-template-columns: minmax(0, 0.72fr) minmax(0, 1.28fr);
  gap: 36px;
  align-items: center;
  padding: 0 0 8px;
}
.cover-portrait {
  position: relative;
  aspect-ratio: 1 / 1;
  max-width: 380px;
  width: 100%;
}
.cover-portrait-frame {
  width: 100%;
  height: 100%;
  border-radius: 24px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-1);
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 800;
  font-size: 3rem;
  position: relative;
  box-shadow: 0 24px 60px oklch(0 0 0 / 0.6);
}
.cover-portrait-frame::after {
  content: '';
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 50% 50%, transparent 35%, oklch(0.08 0.014 90 / 0.85) 100%),
    linear-gradient(180deg, transparent 78%, oklch(0.08 0.014 90 / 0.7)),
    linear-gradient(0deg, transparent 78%, oklch(0.08 0.014 90 / 0.7));
  pointer-events: none;
}
.cover-portrait-frame .avatar-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.cover-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.82rem;
  font-weight: 800;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--accent-secondary);
  margin: 0 0 14px;
}
.cover-eyebrow-bar {
  width: 24px;
  height: 1px;
  background: var(--accent-secondary);
}
.cover-headline {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 900;
  font-size: clamp(2.2rem, 4.6vw, 3.2rem);
  line-height: 0.96;
  letter-spacing: -0.014em;
  color: var(--ink-1);
  margin: 0 0 14px;
}
.cover-body {
  font-size: 1.05rem;
  line-height: 1.5;
  color: var(--ink-2);
  max-width: 56ch;
  margin: 0 0 22px;
}
.cover-stats {
  list-style: none;
  padding: 0 16px 0 0;
  margin: 0;
  display: inline-flex;
  align-items: flex-end;
  gap: 26px;
  flex-wrap: wrap;
}
.cover-stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.cover-stat-num {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 900;
  font-size: 1.8rem;
  line-height: 1;
  color: var(--ink-1);
  font-variant-numeric: tabular-nums;
}
.cover-stat-label {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--ink-3);
}

/* ─── TOC ─────────────────────────────────────────────────────── */
.issue-toc {
  border-top: 1px solid oklch(0.20 0.015 90);
  border-bottom: 1px solid oklch(0.20 0.015 90);
  padding: 18px 0;
  display: flex;
  align-items: center;
  gap: 24px;
  flex-wrap: wrap;
}
.issue-toc-label {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--ink-3);
  margin: 0;
}
.issue-toc-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  gap: 28px;
  flex-wrap: wrap;
}
.issue-toc-list a {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 700;
  font-size: 0.96rem;
  letter-spacing: 0.04em;
  color: var(--ink-1);
  text-decoration: none;
  border-bottom: 1px solid transparent;
  transition: border-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
}
@media (hover: hover) and (pointer: fine) {
  .issue-toc-list a:hover { border-bottom-color: var(--accent-secondary); }
}

/* ─── SECTIONS ────────────────────────────────────────────────── */
.section {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.section-head {
  max-width: 720px;
}
/* THE SIGN ON THE SECTION. This is what a reader scans to find their
   way down the page, and at 12.5px it was the smallest text in a
   layout full of 26px numbers — invisible on a phone and illegible in
   a screen recording. Sized to be seen from across a room, with the
   tracking eased off because wide letterspacing fights legibility as
   the type grows. */
.section-eyebrow {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 1.5rem;
  font-weight: 900;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--accent-secondary);
  margin: 0 0 14px;
  line-height: 1;
}
@media (max-width: 640px) {
  .section-eyebrow { font-size: 1.2rem; letter-spacing: 0.08em; }
}
.section-headline {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 900;
  font-size: clamp(1.8rem, 3.4vw, 2.4rem);
  line-height: 1;
  letter-spacing: -0.008em;
  color: var(--ink-1);
  margin: 0 0 10px;
}
.section-lede {
  font-size: 1.08rem;
  line-height: 1.55;
  color: var(--ink-1);
  margin: 0 0 14px;
  max-width: 60ch;
  font-weight: 500;
}
.section-sub {
  font-size: 0.92rem;
  line-height: 1.5;
  color: var(--ink-3);
  margin: 0;
  max-width: 60ch;
}
.section-sub a {
  color: var(--accent-tertiary);
  text-decoration: none;
  border-bottom: 1px solid currentColor;
}

.section-skeleton {
  opacity: 0.85;
}

/* ─── STANDINGS LIST ─────────────────────────────────────────── */
.standings {
  list-style: none;
  padding: 0;
  margin: 0;
  background: oklch(0.10 0.015 90);
  border: 1px solid oklch(0.20 0.015 90);
  border-radius: 16px;
  overflow: hidden;
}
.standings-row {
  display: grid;
  grid-template-columns: 36px 36px minmax(0, 1fr) auto auto;
  gap: 14px;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid oklch(0.14 0.015 90);
}
.standings-row:last-child { border-bottom: 0; }
.standings-row-leader { background: oklch(0.12 0.013 90); }
.standings-rank {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 800;
  font-size: 0.95rem;
  color: var(--ink-3);
  font-variant-numeric: tabular-nums;
}
.standings-row-leader .standings-rank { color: var(--accent-primary, oklch(0.78 0.18 92)); }
.standings-avatar {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-1);
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.78rem;
  font-weight: 800;
  overflow: hidden;
}
.standings-avatar .avatar-image { width: 100%; height: 100%; object-fit: cover; }
.standings-name {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 700;
  font-size: 1rem;
  color: var(--ink-1);
  letter-spacing: 0.005em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.standings-record {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 700;
  font-size: 0.9rem;
  color: var(--ink-2);
  font-variant-numeric: tabular-nums;
}
.standings-streak {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 800;
  font-size: 0.82rem;
  letter-spacing: 0.04em;
  padding: 3px 8px;
  border-radius: 5px;
  background: oklch(0.14 0.015 90);
  color: var(--ink-1);
  font-variant-numeric: tabular-nums;
}
.standings-streak[data-tone='win']  { color: oklch(0.86 0.16 145); background: oklch(0.74 0.18 145 / 0.14); }
.standings-streak[data-tone='loss'] { color: oklch(0.85 0.20 350); background: oklch(0.70 0.27 350 / 0.14); }

/* ─── CELLAR CALLOUT ──────────────────────────────────────────── */
.cellar-callout {
  padding: 14px 18px;
  border-radius: 14px;
  background:
    radial-gradient(120% 200% at 0% 0%, oklch(0.70 0.22 0 / 0.10), transparent 55%),
    oklch(0.09 0.015 20);
  border: 1px solid oklch(0.70 0.22 0 / 0.22);
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.cellar-eyebrow {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: oklch(0.70 0.22 0);
}
.cellar-body {
  display: flex;
  align-items: center;
  gap: 14px;
}
.cellar-avatar {
  width: 40px; height: 40px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-1);
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.82rem;
  font-weight: 800;
  overflow: hidden;
  opacity: 0.78;
  filter: grayscale(0.28);
  flex: 0 0 auto;
}
.cellar-avatar .avatar-image { width: 100%; height: 100%; object-fit: cover; }
.cellar-text {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
}
.cellar-caption {
  margin: 0;
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 1rem;
  font-weight: 600;
  color: var(--ink-1);
  line-height: 1.4;
}
.cellar-caption strong { font-weight: 800; }
.cellar-caption-stakes {
  display: block;
  margin-top: 4px;
  color: var(--ink-3);
  font-weight: 500;
}
.cellar-meta {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
}
.cellar-meta li {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
}
.cellar-meta-num {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 900;
  font-size: 0.92rem;
  color: var(--ink-1);
  font-variant-numeric: tabular-nums;
}
.cellar-meta-lbl {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 700;
  font-size: 0.66rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--ink-3);
}

/* ─── GAME OF THE WEEK ────────────────────────────────────────── */
.game {
  background:
    radial-gradient(120% 180% at 0% 0%, oklch(0.74 0.18 145 / 0.06), transparent 60%),
    oklch(0.09 0.013 90);
  border: 1px solid oklch(0.18 0.015 90);
  border-radius: 18px;
  padding: 28px 28px 24px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.game-teams {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 28px;
}
.game-team {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}
.game-team-loser { justify-self: end; flex-direction: row-reverse; text-align: right; }
.game-team-avatar {
  width: 64px;
  height: 64px;
  border-radius: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-1);
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 800;
  font-size: 1.1rem;
  overflow: hidden;
  flex: 0 0 auto;
}
.game-team-loser .game-team-avatar { opacity: 0.85; filter: grayscale(0.2); }
.game-team-avatar .avatar-image { width: 100%; height: 100%; object-fit: cover; }
.game-team-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}
.game-team-name {
  margin: 0;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 800;
  font-size: 1.32rem;
  line-height: 1.1;
  color: var(--ink-1);
  letter-spacing: -0.005em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.game-team-record {
  margin: 0;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 700;
  font-size: 0.78rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--ink-3);
}
.game-team-winner .game-team-record { color: oklch(0.86 0.16 145); }
.game-vs {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 800;
  font-size: 0.82rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--ink-3);
  padding: 0 4px;
}
.game-summary {
  margin: 0;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 600;
  font-size: 1.08rem;
  line-height: 1.45;
  color: var(--ink-1);
  border-top: 1px solid oklch(0.16 0.015 90);
  padding-top: 16px;
}

/* ─── AROUND THE LEAGUE ───────────────────────────────────────── */
.around {
  display: flex;
  flex-direction: column;
  gap: 12px;
  /* Sub-section margin so "AROUND THE LEAGUE" reads as its own
     editorial chunk beneath the Game-of-the-Week card, not as a
     trailing footer to it. */
  margin-top: 12px;
}
.around-label {
  margin: 0;
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.74rem;
  font-weight: 800;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--ink-3);
}
.around-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
}
.around-item {
  display: grid;
  grid-template-columns: 56px minmax(0, 1fr);
  gap: 14px;
  align-items: baseline;
  padding: 10px 0;
  border-bottom: 1px solid oklch(0.14 0.015 90);
}
.around-item:last-child { border-bottom: 0; }
.around-score {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 800;
  font-size: 0.9rem;
  color: var(--ink-3);
  font-variant-numeric: tabular-nums;
}
.around-text {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 600;
  font-size: 0.96rem;
  color: var(--ink-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.around-text strong { color: var(--ink-1); font-weight: 800; }
.close-call {
  margin: 14px 0 0;
  padding: 12px 14px;
  border-radius: 10px;
  background: linear-gradient(
    180deg,
    oklch(0.10 0.014 200 / 0.6),
    oklch(0.07 0.010 200 / 0.4)
  );
  border: 1px solid oklch(0.22 0.04 200 / 0.5);
}
.close-call-label {
  margin: 0 0 4px;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.10em;
  text-transform: uppercase;
  color: var(--accent-tertiary);
}
.close-call-body {
  margin: 0;
  font-size: 0.96rem;
  line-height: 1.5;
  color: var(--ink-2);
}
.close-call-body strong { color: var(--ink-1); font-weight: 800; }
.close-call-tag {
  display: inline;
  color: var(--ink-3);
  font-size: 0.88rem;
}
.around-link-line {
  margin: 6px 0 0;
  font-size: 0.92rem;
}
.around-link-line a {
  color: var(--accent-tertiary);
  text-decoration: none;
  border-bottom: 1px solid currentColor;
}

@media (max-width: 720px) {
  .game-teams {
    grid-template-columns: 1fr;
    gap: 14px;
  }
  .game-team-loser { justify-self: stretch; flex-direction: row; text-align: left; }
  .game-vs { justify-self: center; }
}

/* ─── DEPARTMENTS ─────────────────────────────────────────────── */
.departments-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
  gap: 14px;
}
.department-card {
  padding: 18px 20px 16px;
  border-radius: 14px;
  background: oklch(0.09 0.013 90);
  border: 1px solid oklch(0.18 0.015 90);
  /* Accent is carried by the teal label, not a side-stripe. */
  display: flex;
  flex-direction: column;
  gap: 6px;
  /* Belt-and-suspenders: keep all 4 cards visually balanced even
     when one variant fires a single-line and another wraps to two
     lines. The min-height is tuned to fit two lines of the value
     text comfortably. */
  min-height: 116px;
}
.department-label {
  margin: 0;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 800;
  font-size: 0.72rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--accent-tertiary);
}
.department-value {
  margin: 0;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 700;
  font-size: 1.18rem;
  line-height: 1.25;
  color: var(--ink-1);
}

/* ─── CHRONICLES TEASE ───────────────────────────────────────── */
.chronicles-tease {
  padding: 24px 28px;
  border-radius: 16px;
  background:
    radial-gradient(120% 180% at 0% 0%, oklch(0.72 0.18 195 / 0.06), transparent 60%),
    oklch(0.09 0.013 90);
  border: 1px solid oklch(0.18 0.015 90);
  /* Accent is carried by the teal eyebrow, not a side-stripe. */
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.chronicles-tease-eyebrow {
  margin: 0;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 800;
  font-size: 0.74rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--accent-tertiary);
}
.chronicles-tease-body {
  margin: 0;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 600;
  font-size: 1.04rem;
  line-height: 1.5;
  color: var(--ink-1);
}
.chronicles-tease-link {
  align-self: flex-start;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 700;
  font-size: 0.86rem;
  letter-spacing: 0.04em;
  color: var(--accent-tertiary);
  text-decoration: none;
  border-bottom: 1px solid currentColor;
  transition:
    color 140ms cubic-bezier(0.22, 1, 0.36, 1),
    border-bottom-color 140ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
}
.chronicles-tease-link:active {
  transform: scale(0.98);
  transition-duration: 100ms;
}
@media (hover: hover) and (pointer: fine) {
  .chronicles-tease-link:hover {
    color: var(--ink-1);
    border-bottom-color: var(--accent-secondary);
  }
}

/* ─── FOOTER ─────────────────────────────────────────────────── */
.issue-footer {
  padding: 28px 0 0;
  border-top: 1px solid oklch(0.20 0.015 90);
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: center;
}
.issue-footer-end {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 800;
  font-size: 0.86rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--accent-secondary);
  margin: 0;
}
.issue-footer-tagline {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 700;
  font-size: 1rem;
  letter-spacing: 0.04em;
  color: var(--ink-1);
  margin: 0;
}
.issue-footer-reconstructed {
  margin: 8px 0 0;
  max-width: 480px;
  font-size: 0.78rem;
  line-height: 1.45;
  color: var(--ink-3);
  font-style: italic;
}
.issue-footer-archive {
  display: inline-flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  justify-content: center;
  margin: 4px 0 0;
}
.issue-footer-archive-btn {
  appearance: none;
  background: transparent;
  border: 1px solid oklch(0.20 0.015 90);
  border-radius: 8px;
  color: var(--ink-2);
  padding: 8px 14px;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 700;
  font-size: 0.86rem;
  letter-spacing: 0.06em;
  cursor: pointer;
  text-decoration: none;
  transition:
    border-color 160ms cubic-bezier(0.22, 1, 0.36, 1),
    color 160ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
}
.issue-footer-archive-btn:active {
  transform: scale(0.97);
  transition-duration: 100ms;
}
@media (hover: hover) and (pointer: fine) {
  .issue-footer-archive-btn:hover {
    border-color: var(--accent-secondary);
    color: var(--ink-1);
  }
}
.issue-footer-archive-btn-disabled {
  opacity: 0.42;
  cursor: not-allowed;
  pointer-events: none;
}
.issue-footer-archive-note {
  margin: 10px 0 0;
  font-size: 0.78rem;
  color: var(--ink-3);
  font-style: italic;
  text-align: center;
}
.issue-footer-archive-now {
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 800;
  font-size: 0.86rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--accent-secondary);
}
.issue-footer-archive-sep { color: var(--ink-5); }

/* ─── MOBILE ─────────────────────────────────────────────────── */
@media (max-width: 720px) {
  .cover {
    grid-template-columns: 1fr;
    gap: 24px;
  }
  .cover-portrait { max-width: 240px; }
  .standings-row {
    grid-template-columns: 28px 28px minmax(0, 1fr) auto;
    gap: 10px;
    padding: 10px 14px;
  }
  .standings-record { display: none; }
}

/* ─── POINTS-MODE (Phase 1.6) ──────────────────────────────────
   Reuses the existing .cover, .section, .issue-footer styles for
   visual parity with category mode. Only adds the matchup grid
   and a cover-sub line. */

.cover-sub {
  margin: 8px 0 0;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 600;
  font-size: 0.86rem;
  letter-spacing: 0.04em;
  color: var(--ink-3);
}

.points-matchups {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  /* 280px minimum so 4 matchups land as 2×2 on wide screens
     instead of 3+1 with an awkward orphan card. Wider grids
     (8+ matchups) cleanly cascade to 3 columns. */
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 16px;
}
.points-matchup {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px 18px;
  border: 1px solid oklch(0.20 0.015 90);
  border-radius: 14px;
  background: oklch(0.11 0.015 90);
}
.points-matchup[data-status='live'] {
  border-color: oklch(0.50 0.16 145 / 0.45);
}
.points-matchup-eyebrow {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.74rem;
  font-weight: 800;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink-3);
}
.points-matchup[data-status='live'] .points-matchup-eyebrow {
  color: oklch(0.78 0.16 145);
}
.points-matchup-row {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 12px;
}
.points-matchup-side {
  display: flex;
  align-items: center;
  gap: 10px;
}
.points-matchup-away { justify-content: flex-end; }
.points-matchup-avatar {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 900;
  color: oklch(0.12 0.012 90);
  overflow: hidden;
  flex-shrink: 0;
}
.points-matchup-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.points-matchup-id {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.points-matchup-id-away { text-align: right; }
.points-matchup-name {
  margin: 0;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 700;
  font-size: 0.92rem;
  color: var(--ink-1);
  line-height: 1.1;
}
.points-matchup-score {
  margin: 0;
  font-family: 'Barlow Condensed', sans-serif;
  font-weight: 900;
  font-size: 1.4rem;
  color: var(--ink-1);
  font-variant-numeric: tabular-nums;
  line-height: 1;
}
.points-matchup-vs {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink-4, var(--ink-3));
}
.points-matchup-status {
  margin: 0;
  font-size: 0.86rem;
  color: var(--ink-3);
  line-height: 1.4;
}

/* ── ISSUE SECTION ART ──────────────────────────────────────────────
   A fraction of the cover portrait on purpose: identity marks that say
   whose story this is, not illustrations competing with the lead. */
.issue-sec-top { display: flex; align-items: flex-start; gap: 22px; }
/* The lead section resuming under the cover: a label, not a headline. */
.issue-sec-resume { margin: 0 0 14px; }
.points-matchup-seed {
  margin: 2px 0 0;
  font-family: 'Barlow Condensed', sans-serif; font-weight: 700;
  font-size: 0.78rem; letter-spacing: 0.06em;
  color: oklch(0.62 0.01 90);
  /* "No. 6 · 1-0" was breaking across two lines and orphaning the
     record's second digit. */
  white-space: nowrap;
}
.issue-sec-copy { flex: 1; min-width: 0; }
.issue-sec-art { display: flex; flex: none; padding-top: 4px; }
.issue-sec-logo {
  width: 78px; height: 78px; border-radius: 18px;
  display: grid; place-items: center; overflow: hidden;
  font-weight: 800; font-size: 1.1rem; flex: none;
}
/* A second mark overlaps the first — the two teams are set against
   each other, which is what those sections are about. */
.issue-sec-logo.is-second { margin-left: -22px; box-shadow: -6px 0 0 0 oklch(0.06 0.01 90); }
@media (max-width: 700px) {
  .issue-sec-top { flex-direction: column; gap: 14px; }
  .issue-sec-logo { width: 58px; height: 58px; border-radius: 14px; }
}

/* ── WIRE ROWS ──────────────────────────────────────────────────────
   Its own grid. The standings row is built for a rank, a crest and a
   record; forcing a player + team + bid through it truncated every
   name to three characters. */
/* A MEASURE, not the whole viewport. The section head has always been
   capped at 720px; the rows were not, so on a wide screen a name and
   its number sat 1,400px apart and the page read as two documents at
   two different widths. Capping the rows is worth more than any
   amount of extra type size — it shortens the distance the eye has to
   travel to join a player to what he cost. */
.issue-wire {
  list-style: none; padding: 0; margin: 18px 0 0;
  display: flex; flex-direction: column; gap: 10px;
  max-width: 900px;
}
.issue-wire-row {
  display: flex; align-items: center; gap: 18px;
  padding: 16px 20px; border-radius: 14px;
  background: oklch(0.09 0.012 90); border: 1px solid oklch(0.18 0.015 90);
}
.issue-wire-logo {
  width: 44px; height: 44px; border-radius: 11px; flex: none;
  display: grid; place-items: center; overflow: hidden; font-size: 0.8rem; font-weight: 700;
}
.issue-wire-copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
/* Identity: the smallest thing in the row, because it is the label. */
.issue-wire-who {
  font-family: 'Barlow Condensed', sans-serif; font-weight: 700;
  font-size: 0.8rem; letter-spacing: 0.1em; text-transform: uppercase;
  color: oklch(0.62 0.01 90);
}
.issue-wire-name { font-weight: 700; font-size: 1.2rem; line-height: 1.15; }
/* The row's one interesting sentence. Sized to be read, not skimmed
   past — it used to sit at 12.5px in the same grey as the position. */
.issue-wire-note { font-size: 0.95rem; color: oklch(0.78 0.01 90); }
.issue-wire-sub { font-size: 0.95rem; color: oklch(0.78 0.01 90); }


/* The chase bar. Deliberately thin: it is a feeling about how close
   somebody is, not a chart to read values off. Gold while chasing,
   pink once the row IS the record. */
.issue-chase {
  display: block; height: 4px; border-radius: 999px; margin: 0.35rem 0 0.3rem;
  background: oklch(0.26 0.02 90); overflow: hidden;
}
.issue-chase-fill {
  display: block; height: 100%; border-radius: 999px;
  background: oklch(0.85 0.17 92);
  transition: width 0.6s ease;
}
.issue-chase-fill.is-held { background: oklch(0.70 0.27 350); }

/* Whoever is next up the list. Sits at the far right of the row,
   PAST the target number, because it is a different measurement on a
   different scale — the bar is distance to a round number, this is
   distance to a team. Between the two they read as one quantity. */
.issue-ahead {
  display: flex; align-items: center; gap: 0.35rem; flex: none;
  padding-left: 0.8rem; margin-left: 0.15rem;
  border-left: 1px solid oklch(0.20 0.015 90);
}
.issue-ahead-logo {
  width: 22px; height: 22px; border-radius: 6px; flex: none; overflow: hidden;
  display: grid; place-items: center;
  background: oklch(0.24 0.02 90); font-weight: 800; font-size: 0.55rem;
  color: oklch(0.62 0.01 90);
}
.issue-ahead-logo .avatar-image { width: 100%; height: 100%; object-fit: cover; }
.issue-ahead-gap {
  font-family: 'Barlow Condensed', sans-serif; font-weight: 800;
  font-size: 0.8rem; letter-spacing: 0.03em; color: oklch(0.72 0.13 60);
}
/* At the top of the list the gap is daylight held, not ground owed. */
.issue-ahead-gap.is-clear { color: oklch(0.74 0.18 145); }

/* ── COMPARISON ROWS ────────────────────────────────────────────────
   Two teams measured against each other — a tie at the top of the
   all-time list, a record changing hands.

   STACKED, WITH THE TRACKS IN ONE COLUMN. Side by side, each side got
   half the width and two equal figures drew two half-length bars that
   started and ended at different x — which is the exact thing a
   comparison exists to disprove. One grid, shared columns, so equal
   numbers are visibly equal and one-ahead is visibly one longer. */
/* Division headings and rule zones on the race table. The edge colour
   is the line a league's rules draw: bye, in, promotion, relegation. */
.issue-wire-group {
  list-style: none;
  margin: 18px 0 4px;
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: oklch(0.72 0.01 90);
}
.issue-wire-group:first-child { margin-top: 0; }
.issue-wire-row.zone-bye,
.issue-wire-row.zone-playoff,
.issue-wire-row.zone-promotion,
.issue-wire-row.zone-relegation { box-shadow: inset 3px 0 0 var(--zone); }
.issue-wire-row.zone-bye { --zone: oklch(0.82 0.16 85); }
.issue-wire-row.zone-playoff { --zone: oklch(0.72 0.14 160); }
.issue-wire-row.zone-promotion { --zone: oklch(0.78 0.14 230); }
.issue-wire-row.zone-relegation { --zone: oklch(0.65 0.2 25); }
.issue-wire-row.issue-versus { flex-direction: column; align-items: stretch; gap: 10px; }
.issue-versus-side {
  display: grid;
  grid-template-columns: 34px minmax(0, 9.5rem) 1fr auto;
  align-items: center;
  gap: 0 12px;
}
.issue-versus-side .issue-chase { margin: 0; }
.issue-versus-name {
  font-weight: 700; font-size: 0.9rem;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.issue-versus-value {
  font-family: 'Barlow Condensed', sans-serif; font-weight: 900;
  font-size: 1.05rem; min-width: 2.5rem; text-align: right;
}
.issue-versus-sub {
  margin: 0; font-size: 0.78rem; color: oklch(0.62 0.01 90);
}

@media (max-width: 640px) {
  .issue-versus-side { grid-template-columns: 28px minmax(0, 6rem) 1fr auto; gap: 0 8px; }
}
.standings-move {
  display: inline-block; margin-left: 0.45rem;
  font-family: 'Barlow Condensed', sans-serif; font-weight: 800;
  font-size: 0.72rem; letter-spacing: 0.04em;
}
.standings-move.is-up { color: oklch(0.74 0.18 145); }
.standings-move.is-down { color: oklch(0.65 0.20 25); }

.issue-rival {
  display: flex; align-items: center; gap: 0.6rem;
  margin: 0.15rem 0 0.4rem;
}
.issue-rival-logo {
  width: 26px; height: 26px; border-radius: 7px; flex: none; overflow: hidden;
  display: grid; place-items: center; background: oklch(0.24 0.02 90);
  font-weight: 800; font-size: 0.6rem; color: oklch(0.62 0.01 90);
}
.issue-rival-logo .avatar-image { width: 100%; height: 100%; object-fit: cover; }
.issue-rival-body { flex: 1; min-width: 0; }
.issue-rival-name {
  display: block; font-size: 0.8rem; font-weight: 700;
  color: oklch(0.85 0.008 90); margin-bottom: 0.2rem;
}
.issue-rival-value {
  flex: none; font-family: 'Barlow Condensed', sans-serif; font-weight: 900;
  font-size: 0.95rem; color: oklch(0.85 0.008 90);
}
.issue-wire-value {
  font-family: 'Barlow Condensed', sans-serif; font-weight: 900;
  font-size: 1.6rem; flex: none; line-height: 1;
}

/* Storylines. One or two short claims, set to be read rather than
   skimmed — this is the reason the card exists before kickoff. */
.points-matchup-stories {
  list-style: none; margin: 0.65rem 0 0; padding: 0;
  display: flex; flex-direction: column; gap: 0.3rem;
}
.points-matchup-stories li {
  font-size: 0.95rem; line-height: 1.35; color: oklch(0.82 0.01 90);
  padding-left: 0.85rem; position: relative;
}
.points-matchup-stories li::before {
  content: ''; position: absolute; left: 0; top: 0.55em;
  width: 4px; height: 4px; border-radius: 999px;
  background: oklch(0.70 0.27 350);
}

/* ── ISSUE SECTION DENSITY ──────────────────────────────────────────
   The cover is the loudest thing on the page and everything after it
   steps down. Previously every section rendered at identical weight
   with identical padding, so five sections read as five press releases
   and the page was a long scroll for one screen of content.

   Only the assembled-issue sections are affected — the legacy blocks
   keep their own spacing. */
.issue-sec {
  gap: 12px;
  padding-block: 4px;
}
.issue-sec .section-headline {
  /* Below the cover, above the body. A section headline competing with
     the lead at the same size is what flattened the hierarchy. */
  font-size: clamp(1.45rem, 2.4vw, 1.9rem);
}
.issue-sec .section-lede {
  max-width: 62ch;
  margin-top: 2px;
}
.issue-sec .cover-stats { margin-top: 4px; }
/* The field is the one section that earns its length — it is ten teams
   and people read their own. Everything else stays compact. */
.issue-sec .standings { margin-top: 10px; }

/* ── PRESENT CONTROLS ───────────────────────────────────────────────
   Attached to their subject rather than piled in one row. Small, so
   six of them down a page read as controls and not as a call to
   action competing with the copy. */
.issue-sec-bar { display: flex; align-items: center; gap: 12px; justify-content: space-between; }
.issue-sec-present { display: inline-flex; gap: 6px; flex: none; }
.issue-present-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 12px; border-radius: 999px;
  font-size: 0.7rem; font-weight: 700; letter-spacing: 0.1em;
  text-transform: uppercase; text-decoration: none;
  color: oklch(0.85 0.17 92);
  border: 1px solid oklch(0.4 0.09 92);
  background: oklch(0.14 0.03 92);
  white-space: nowrap;
}
.issue-present-btn:hover { background: oklch(0.2 0.05 92); }

/* Neutral, not gold. Gold is Present, which is the specialist tool
   behind a setting; this is the ordinary action and should not compete
   with it for attention. */
.issue-share-btn {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 6px 12px; border-radius: 999px; cursor: pointer;
  font-size: 0.7rem; font-weight: 700; letter-spacing: 0.1em;
  font-family: inherit; text-transform: uppercase; white-space: nowrap;
  color: oklch(0.82 0.01 90);
  border: 1px solid oklch(0.32 0.012 90);
  background: oklch(0.14 0.012 90);
}
.issue-share-btn:hover:not(:disabled) { background: oklch(0.2 0.014 90); }
.issue-share-btn:disabled { opacity: 0.6; cursor: default; }

.issue-share-error {
  position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%);
  z-index: 60; padding: 12px 20px; border-radius: 999px;
  background: oklch(0.2 0.06 25); border: 1px solid oklch(0.42 0.12 25);
  color: oklch(0.94 0.02 25); font-size: 0.9rem; font-weight: 600;
}
.issue-present-btn-alt { padding: 6px 10px; letter-spacing: 0; }
.issue-present-btn-lead {
  font-size: 0.78rem; padding: 10px 18px;
  background: oklch(0.85 0.17 92); color: oklch(0.15 0.02 90);
  border-color: transparent;
}
.issue-present-btn-lead:hover { background: oklch(0.9 0.17 92); }
.issue-share {
  display: flex; align-items: center; gap: 14px; flex-wrap: wrap;
  margin: 4px 0 18px;
}
.issue-share-btn {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.82rem; font-weight: 800; letter-spacing: 0.14em;
  text-transform: uppercase; cursor: pointer;
  padding: 9px 20px; border-radius: 999px;
  background: transparent; color: oklch(0.85 0.17 92);
  border: 1px solid oklch(0.85 0.17 92);
}
.issue-share-btn:hover { background: oklch(0.85 0.17 92); color: oklch(0.16 0.02 90); }
.issue-share-hint { font-size: 0.82rem; color: oklch(0.58 0.01 90); }

.issue-present-all { display: flex; gap: 10px; align-items: center; margin: 4px 0 8px; }
@media (max-width: 700px) {
  .issue-sec-bar { flex-wrap: wrap; }
}
</style>
