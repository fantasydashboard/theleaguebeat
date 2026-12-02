<template>
  <!-- Always vertical. The deck exists to produce social-format images;
       a widescreen variant would be a format nobody exports. -->
  <div class="present is-vertical is-export">
    <!-- Loading / error / empty states, before any deck exists. -->
    <div v-if="loading" class="present-msg">Building the deck…</div>

    <div v-else-if="error" class="present-msg">
      <p class="present-msg-head">This deck couldn't be built.</p>
      <p class="present-msg-body">{{ error }}</p>
      <router-link :to="backLink" class="present-exit">Back to the league</router-link>
    </div>

    <div v-else-if="!deck" class="present-msg">
      <p class="present-msg-head">Nothing to export yet.</p>
      <p class="present-msg-body">
        There isn't enough here to build this deck yet. Decks appear as
        the season gives them something to say.
      </p>
      <router-link :to="backLink" class="present-exit">Back to the league</router-link>
    </div>

    <template v-else>
      <header class="present-chrome">
        <span class="present-chrome-brand">Drop Zone League</span>
        <span class="present-chrome-deck">{{ deck.title }} · {{ deck.slides.length }} slides</span>
        <button type="button" class="present-go-btn" @click="present(0)">▶ Present</button>
        <button
          type="button"
          class="present-export-btn"
          :disabled="exporting"
          @click="exportAll"
        >
          {{ exporting ? `Saving ${done}/${deck.slides.length}…` : 'Download all' }}
        </button>
        <router-link :to="backLink" class="present-chrome-exit">Exit</router-link>
      </header>

      <!-- Presenting chrome: position, and the way out. Deliberately
           thin — anything else on screen competes with the slide. -->
      <div v-if="presenting" class="stage-bar">
        <button type="button" class="stage-nav" :disabled="slideIdx === 0" @click.stop="stepPresent(-1)">←</button>
        <span class="stage-count">{{ slideIdx + 1 }} / {{ slideCount }}</span>
        <button
          type="button"
          class="stage-nav"
          :disabled="slideIdx >= slideCount - 1"
          @click.stop="stepPresent(1)"
        >→</button>
        <button type="button" class="stage-exit" @click.stop="presenting = false">Esc</button>
      </div>

      <p v-if="exportNote" class="present-note" :data-tone="exportTone">{{ exportNote }}</p>

      <!-- Every slide, laid out to scroll. Each frame is a true
           1080x1920 and only SCALED for preview, so what is captured is
           what ships rather than whatever size the window happens to be. -->
      <div
        :class="presenting ? 'stage' : 'sheet'"
        :style="presenting ? { '--stage-scale': String(stageScale) } : undefined"
      >
        <figure
          v-for="(slide, si) in deck.slides"
          v-show="!presenting || si === slideIdx"
          :key="si"
          :class="presenting ? 'stage-item' : 'sheet-item'"
          @click="presenting && stepPresent(1)"
        >
          <div :class="presenting ? 'stage-frame' : 'frame'" :ref="(el) => setFrame(el, si)">
            <main class="present-stage">
        <!-- COLD OPEN -->
        <section v-if="slide.kind === 'cold-open'" class="slide slide-cold">
          <!-- The league's own crest, when the platform gave us one.
               A cover carrying the league's badge reads as theirs; one
               without reads as a template. -->
          <img
            v-if="slide.logoUrl"
            class="cold-crest"
            :src="slide.logoUrl"
            alt=""
            @error="($event.target as HTMLImageElement).remove()"
          />
          <p class="cold-brand">Drop Zone League</p>
          <h1 class="cold-title">{{ slide.title }}</h1>
          <p class="cold-sub">{{ slide.subtitle }}</p>
          <p v-if="slide.meta" class="cold-meta">{{ slide.meta }}</p>
        </section>

        <!-- STATEMENT -->
        <section v-else-if="slide.kind === 'statement'" class="slide slide-statement">
          <!-- Who the claim is about, before the claim. -->
          <div v-if="slide.crests?.length" class="stmt-crests">
            <span
              v-for="(c, ci) in slide.crests"
              :key="ci"
              class="stmt-crest"
              :style="{ background: c.logoColor ? `linear-gradient(135deg, ${c.logoColor})` : undefined }"
            >
              <img v-if="c.logoUrl" :src="c.logoUrl" alt="" @error="($event.target as HTMLImageElement).remove()" />
              <span v-else>{{ c.logoInitials || c.name.slice(0, 2).toUpperCase() }}</span>
            </span>
          </div>
          <p class="slide-eyebrow">{{ slide.eyebrow }}</p>
          <h2 class="slide-headline">{{ slide.headline }}</h2>
          <p v-if="slide.support" class="slide-support">{{ slide.support }}</p>
          <ul v-if="slide.chips?.length" class="slide-chips" role="list">
            <li v-for="c in slide.chips" :key="c.label" class="slide-chip">
              <span class="slide-chip-value">{{ c.value }}</span>
              <span class="slide-chip-label">{{ c.label }}</span>
            </li>
          </ul>
        </section>

        <!-- LIST -->
        <section v-else-if="slide.kind === 'list'" class="slide slide-list">
          <p class="slide-eyebrow">{{ slide.eyebrow }}</p>
          <h2 class="slide-headline">{{ slide.headline }}</h2>
          <p v-if="slide.support" class="slide-support slide-support-tight">{{ slide.support }}</p>
          <!-- Dense once a list runs long: ten rows at the roomy size
               overflow the stage, and the presenter cannot reach the
               bottom of their own grade sheet. -->
          <ol
            class="list-rows"
            :class="{
              'is-dense': slide.rows.length > 6,
              'is-split': slide.rows.length > 6,
            }"
            :style="slide.rows.length > 6
              ? { '--rows-per-column': rowsPerColumn(slide.rows.length) }
              : undefined"
            role="list"
          >
            <li
              v-for="(row, i) in slide.rows"
              :key="`${row.label}-${i}`"
              class="list-row"
            >
              <span v-if="row.lead" class="list-lead">{{ row.lead }}</span>
              <span
                v-if="row.logoUrl || row.logoColor"
                class="list-logo"
                :style="{ background: row.logoColor ? `linear-gradient(135deg, ${row.logoColor})` : undefined }"
                aria-hidden="true"
              >
                <img v-if="row.logoUrl" :src="proxied(row.logoUrl)" class="list-logo-img" alt="" />
                <span v-else class="list-logo-initials">{{ row.logoInitials }}</span>
              </span>
              <span class="list-copy">
                <span class="list-label">{{ row.label }}</span>
                <span v-if="row.sub" class="list-sub">{{ row.sub }}</span>
              </span>
              <span v-if="row.value" class="list-value">{{ row.value }}</span>
            </li>
          </ol>
        </section>

        <!-- TEAM CARD — one team, one slide. -->
        <section
          v-else-if="slide.kind === 'team-card'"
          class="slide slide-team"
          :class="{ 'has-team-color': !!slide.logoColor }"
          :style="slide.logoColor ? { '--team-wash': slide.logoColor } : undefined"
        >
          <p class="slide-eyebrow">{{ slide.eyebrow }}</p>
          <div class="team-head">
            <!-- A grade takes the hero slot and pushes the rank down to
                 a small line, because the letter IS the rank — showing
                 both large is the same claim twice. Without a grade
                 (the board deck) the rank stays the hero exactly as
                 before. -->
            <span v-if="slide.grade" class="team-grade">{{ slide.grade }}</span>
            <template v-else>
              <span class="team-rank">{{ slide.rank }}</span>
              <span class="team-rank-of">of {{ slide.fieldSize }}</span>
            </template>
            <span
              v-if="slide.logoUrl || slide.logoColor"
              class="team-logo"
              :style="{ background: slide.logoColor ? `linear-gradient(135deg, ${slide.logoColor})` : undefined }"
              aria-hidden="true"
            >
              <img v-if="slide.logoUrl" :src="proxied(slide.logoUrl)" class="team-logo-img" alt="" />
              <span v-else class="team-logo-initials">{{ slide.logoInitials }}</span>
            </span>
            <span class="team-identity">
              <h2 class="team-name">{{ slide.teamName }}</h2>
              <span class="team-meta">
                <span v-if="slide.grade" class="team-place">
                  {{ ordinalOf(slide.rank) }} of {{ slide.fieldSize }}
                </span>
                <span v-if="slide.slot" class="team-slot">{{ slide.slot }}</span>
                <span v-if="slide.tier" class="team-tier">{{ slide.tier }}</span>
                <!-- Movement is omitted entirely when there is nothing
                     to report, never rendered as a hollow "+0". -->
                <span
                  v-if="slide.movement"
                  class="team-move"
                  :data-dir="slide.movement.places > 0 ? 'up' : 'down'"
                >
                  {{ slide.movement.places > 0 ? '▲' : '▼' }}
                  {{ Math.abs(slide.movement.places) }} {{ slide.movement.label }}
                </span>
              </span>
            </span>
          </div>

          <!-- Directly under the grade, never separated from it: the
               letters are a curve, so one shown without the figure
               that earned it asserts more than the data supports. -->
          <p class="team-stat">
            <span class="team-stat-value">{{ slide.statValue }}</span>
            <span class="team-stat-label">{{ slide.statLabel }}</span>
          </p>

          <!-- Their first three picks. Hidden in vertical, where one
               face reads at arm's length and four do not. -->
          <ul v-if="slide.players?.length" class="team-players" role="list">
            <li v-for="p in slide.players" :key="p.name" class="team-player">
              <span class="team-player-face">
                <img
                  v-if="p.imageUrl && !failedImages.has(p.imageUrl)"
                  :src="proxied(p.imageUrl)"
                  class="team-player-img"
                  alt=""
                  @error="onImageError(p.imageUrl)"
                />
                <span v-else class="team-player-initials">{{ initialsOf(p.name) }}</span>
              </span>
              <span class="team-player-name">{{ p.name }}</span>
              <span v-if="p.sub" class="team-player-sub">{{ p.sub }}</span>
            </li>
          </ul>

          <!-- The one pick they'll be asked about. -->
          <div v-if="slide.highlight" class="team-highlight">
            <span class="team-player-face is-large">
              <img
                v-if="slide.highlight.imageUrl && !failedImages.has(slide.highlight.imageUrl)"
                :src="proxied(slide.highlight.imageUrl)"
                class="team-player-img"
                alt=""
                @error="onImageError(slide.highlight.imageUrl)"
              />
              <span v-else class="team-player-initials">
                {{ initialsOf(slide.highlight.name) }}
              </span>
            </span>
            <span class="team-highlight-copy">
              <span class="team-highlight-tag" :data-kind="slide.highlight.label.toLowerCase()">
                {{ slide.highlight.label }}
              </span>
              <span class="team-highlight-name">{{ slide.highlight.name }}</span>
              <span v-if="slide.highlight.sub" class="team-highlight-sub">
                {{ slide.highlight.sub }}
              </span>
            </span>
          </div>

          <ul v-if="slide.chips?.length" class="slide-chips" role="list">
            <li v-for="c in slide.chips" :key="c.label" class="slide-chip">
              <span class="slide-chip-value">{{ c.value }}</span>
              <span class="slide-chip-label">{{ c.label }}</span>
            </li>
          </ul>

          <ul v-if="slide.notes?.length" class="team-notes" role="list">
            <li v-for="n in slide.notes" :key="n" class="team-note">{{ n }}</li>
          </ul>
        </section>

        <!-- SPOTLIGHT — one thing, alone. What a list row becomes in
             vertical: a waiver claim, a matchup, one side of a trade. -->
        <section v-else-if="slide.kind === 'spotlight'" class="slide slide-spot">
          <p class="slide-eyebrow">{{ slide.eyebrow }}</p>
          <div
            v-if="slide.imageUrl || slide.logoUrl || slide.logoColor"
            class="spot-art"
            :style="{ background: slide.logoColor ? `linear-gradient(135deg, ${slide.logoColor})` : undefined }"
          >
            <img v-if="slide.imageUrl" :src="proxied(slide.imageUrl)" class="spot-face" alt="" />
            <img v-else-if="slide.logoUrl" :src="proxied(slide.logoUrl)" class="spot-face" alt="" />
            <span v-else class="spot-initials">{{ slide.logoInitials }}</span>
          </div>
          <h2 class="spot-title">{{ slide.title }}</h2>
          <p v-if="slide.subtitle" class="spot-sub">{{ slide.subtitle }}</p>
          <p v-if="slide.statValue" class="spot-stat">
            <span class="spot-stat-value">{{ slide.statValue }}</span>
            <span v-if="slide.statLabel" class="spot-stat-label">{{ slide.statLabel }}</span>
          </p>
        </section>

        <!-- SIGN OFF -->
        <section v-else class="slide slide-signoff">
          <h2 class="signoff-headline">{{ slide.headline }}</h2>
          <p v-if="slide.sub" class="signoff-sub">{{ slide.sub }}</p>
          <p class="signoff-brand">Drop Zone League</p>
        </section>
      </main>
          </div>
          <figcaption v-if="!presenting" class="sheet-cap">
            <span class="sheet-num">{{ String(si + 1).padStart(2, '0') }}</span>
            <span class="sheet-name">{{ slideLabel(slide) }}</span>
            <button type="button" class="sheet-one" @click="exportOne(si)">Save</button>
          </figcaption>
        </figure>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { espnSportFor } from '@/utils/espnSport'
import { useLeaguesStore } from '@/stores/leaguesNew'
import { sleeperLeagueToCategoryData } from '@/editorial/adapters/sleeperAdapter'
import { espnLeagueToCategoryData } from '@/editorial/adapters/espnAdapter'
import { yahooLeagueToCategoryData } from '@/editorial/adapters/yahooAdapter'
import { buildDraftDeck } from '@/editorial/present/buildDraftDeck'
import { playerHeadshotUrl } from '@/utils/playerHeadshot'
import { buildBoardDeck, type BoardDeckTeam } from '@/editorial/present/buildBoardDeck'
import { buildWireDeck } from '@/editorial/present/buildWireDeck'
import {
  rankRosterStrength,
  startingSlots,
  type RosterPlayer,
} from '@/editorial/points/rosterStrength'
import { computePointsPowerScores } from '@/editorial/points/powerScore'
import { hasPlayedGames } from '@/editorial/leagueCore'
import type { LeagueDataH2HPoints } from '@/editorial/types'
import {
  projectSeason,
  weeklyScoreSpread,
  type ScheduledGame,
} from '@/editorial/points/projectedSeason'
import {
  buildDraftBaseline,
  projectionsUrl,
  scoringFor,
  type DraftBaseline,
  type SleeperScoring,
  ASSUMED_SCORING,
} from '@/editorial/points/sleeperProjections'
import {
  bridgePicks,
  buildPlayerIdBridge,
  SLEEPER_PLAYERS_URL,
  type BridgePlatform,
} from '@/editorial/points/playerIdBridge'
import type { PresentDeck, PresentSlide } from '@/editorial/present/types'
import { deckFromIssue, type PresentFormat } from '@/editorial/issue/toSlides'
import {
  chooseTarget,
  frameToPng,
  proxied,
  slideFilename,
} from '@/editorial/present/exportSlides'
import { loadIssue as assembleIssue } from '@/editorial/issue/loadIssue'
import { fetchLeagueRules } from '@/services/leagueRules'
import { buildLiveDeck } from '@/editorial/issue/buildLiveDeck'
import { buildMondayDesk } from '@/editorial/issue/buildMondayDesk'
import { buildMondayDeck } from '@/editorial/issue/buildMondayDeck'
import {
  projectSides,
  buildRemainingIndex,
  buildPendingIndex,
  teamsStillPlaying,
  scheduleUrl,
} from '@/editorial/points/liveRemaining'

const route = useRoute()
const leaguesStore = useLeaguesStore()

const loading = ref(true)
const error = ref<string | null>(null)
const deck = ref<PresentDeck | null>(null)

/** Which slide, and how many rows of it are revealed. */
/**
 * The deck is always cut vertical.
 *
 * The old landscape mode and its toggle are gone: this screen exists to
 * produce 1080x1920 images, and a widescreen variant would be a format
 * nobody exports. `deckFromIssue` still understands both — only the
 * view has an opinion.
 */
const format: PresentFormat = 'vertical'

/* PRESENTING, as opposed to exporting.
 *
 * This screen was reduced to an image exporter — a contact sheet with
 * a Save under every card — and the route kept the name "present"
 * while no longer presenting anything. A commissioner opening it to
 * talk a room through Monday night got a grid of thumbnails.
 *
 * So the sheet stays (the cards are still worth exporting) and a
 * presenting mode sits over it: one slide, full bleed, advanced by
 * key or click. Same deck, same slides, different surface. */
const presenting = ref(false)
const slideIdx = ref(0)

/* FIT THE SCREEN, and in the screen's own shape.
 *
 * Two things were wrong and the second is the real one.
 *
 * The frame is scaled by a flat `scale(0.24)` — correct for a contact
 * sheet of thumbnails, and presenting inherited it, so a slide
 * rendered at 259x461 in the middle of a monitor.
 *
 * But scaling that frame up would still be wrong, because the deck is
 * cut 1080x1920. That is a phone shape, chosen when this screen became
 * a social-card exporter. A 9:16 slide on a 16:9 screen can only ever
 * fill about a third of the width however well it is scaled, and this
 * is for presenting to a league over video. So presenting switches the
 * frame to 1920x1080 and scales THAT to fit.
 *
 * Export keeps 1080x1920 — the cards are still for phones.
 */
const STAGE_W = 1920
const STAGE_H = 1080
const stageScale = ref(1)
function fitStage() {
  if (!presenting.value) return
  // Leave room for the control bar rather than letting it sit on the
  // slide's last line.
  const pad = 96
  stageScale.value = Math.min(
    (window.innerWidth - 32) / STAGE_W,
    (window.innerHeight - pad) / STAGE_H,
  )
}
watch(presenting, (on) => { if (on) nextTick(fitStage) })
onMounted(() => window.addEventListener('resize', fitStage))
onBeforeUnmount(() => window.removeEventListener('resize', fitStage))

const slideCount = computed(() => deck.value?.slides.length ?? 0)

// Applied wherever the deck lands rather than at each of the five
// return points, so a new deck type cannot forget it.
watch(deck, (d) => {
  if (d && wantsPresenting()) present(0)
})

function present(from = 0) {
  slideIdx.value = from
  presenting.value = true
}

/* ?present=1 — open presenting rather than on the export sheet.
 *
 * Both surfaces are wanted: the sheet produces the cards, the stage
 * runs the room. But a link labelled "Present what everyone needs"
 * landing on a grid of thumbnails with Save buttons under them is the
 * wrong answer to its own label, so the desk's link carries the flag
 * and the export route stays the bare URL. */
const wantsPresenting = () => {
  const q = route.query.present
  return q === '1' || q === 'true' || q === ''
}
function stepPresent(delta: number) {
  if (!presenting.value) return
  const next = slideIdx.value + delta
  // Stop at both ends rather than wrapping: a deck that loops back to
  // the cover mid-sentence reads as a bug from the back of a room.
  slideIdx.value = Math.min(Math.max(next, 0), Math.max(0, slideCount.value - 1))
}
function onPresentKey(e: KeyboardEvent) {
  if (!presenting.value) return
  if (e.key === 'Escape') { presenting.value = false; return }
  if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
    e.preventDefault(); stepPresent(1)
  } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
    e.preventDefault(); stepPresent(-1)
  }
}
onMounted(() => window.addEventListener('keydown', onPresentKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onPresentKey))

const backLink = computed(() => {
  const id = route.params.leagueId
  return typeof id === 'string' ? `/leagues/${id}/the-issue` : '/'
})

/**
 * Headshots that 404'd, so the face falls back to initials.
 *
 * Sleeper has no image for every player it projects, and a broken-image
 * icon baked into an exported PNG is permanent in a way an on-screen
 * one is not.
 */
const failedImages = ref(new Set<string>())
function onImageError(url: string | undefined): void {
  if (!url) return
  failedImages.value = new Set(failedImages.value).add(url)
}

/** "Ja'Marr Chase" → "JC". The fallback inside a face. */
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

/** "3rd of 10" — the rank, once a grade has taken the hero slot. */
function ordinalOf(n: number): string {
  const rem100 = n % 100
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
}

/* ── Export ────────────────────────────────────────────────────── */

/** Live element per slide index, so a frame can be rasterised on demand. */
const frames = new Map<number, HTMLElement>()
function setFrame(el: unknown, i: number): void {
  if (el instanceof HTMLElement) frames.set(i, el)
  else frames.delete(i)
}

const exporting = ref(false)
const done = ref(0)
const exportNote = ref('')
const exportTone = ref<'ok' | 'bad'>('ok')

/** A short, filename-friendly name for a slide, from whatever it has. */
function slideLabel(s: PresentSlide): string {
  if (s.kind === 'team-card') return `${s.rank}-${s.teamName}`
  if (s.kind === 'spotlight') return s.title
  if (s.kind === 'cold-open') return s.subtitle || s.title
  if (s.kind === 'sign-off') return 'end'
  // Only `statement` and `list` remain, and both carry a headline.
  return s.headline
}

async function exportAll(): Promise<void> {
  const d = deck.value
  if (!d || exporting.value) return
  const target = await chooseTarget()
  if (!target) return // picker dismissed — not a failure

  exporting.value = true
  done.value = 0
  exportNote.value = ''
  try {
    for (let i = 0; i < d.slides.length; i++) {
      const el = frames.get(i)
      if (!el) throw new Error(`Slide ${i + 1} is not rendered.`)
      const blob = await frameToPng(el)
      await target.write(slideFilename(i, d.slides.length, slideLabel(d.slides[i])), blob)
      done.value = i + 1
    }
    exportTone.value = 'ok'
    exportNote.value = `${d.slides.length} images saved to ${target.label}.`
  } catch (err) {
    // Report how far it got: a partial export is still usable, and
    // "it failed" without a count sends you back to slide one.
    exportTone.value = 'bad'
    exportNote.value = `Stopped after ${done.value}. ${(err as Error).message}`
  } finally {
    exporting.value = false
  }
}

async function exportOne(i: number): Promise<void> {
  const d = deck.value
  const el = frames.get(i)
  if (!d || !el || exporting.value) return
  exporting.value = true
  try {
    const blob = await frameToPng(el)
    const name = slideFilename(i, d.slides.length, slideLabel(d.slides[i]))
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    exportTone.value = 'ok'
    exportNote.value = `Saved ${name}.`
  } catch (err) {
    exportTone.value = 'bad'
    exportNote.value = (err as Error).message
  } finally {
    exporting.value = false
  }
}

/**
 * Rows per column for a long list.
 *
 * The grid derives its column COUNT from this — `grid-auto-flow:
 * column` with a fixed row count creates as many columns as the rows
 * need. So capping rows per column caps the list's HEIGHT, and the
 * height is the whole problem: a fourteen-team league in two columns
 * is seven rows tall, which overflows a 700px-high window by a hair
 * and takes the winner with it. Three columns at five rows is the same
 * height as a ten-team league, which fits every viewport measured.
 */
function rowsPerColumn(total: number): number {
  const columns = total > 12 ? 3 : 2
  return Math.ceil(total / columns)
}


/** Pair one week's raw entries into scheduled games. `matchup_id` is
 *  null for byes and unpaired teams — grouping before filtering would
 *  invent games between teams that never met. */
function pairSchedule(
  week: number,
  entries: { roster_id?: number; matchup_id?: number | null }[],
): ScheduledGame[] {
  const byId = new Map<number, string[]>()
  for (const e of entries) {
    if (e?.matchup_id == null || e.roster_id == null) continue
    byId.set(e.matchup_id, [...(byId.get(e.matchup_id) ?? []), String(e.roster_id)])
  }
  const games: ScheduledGame[] = []
  for (const pair of byId.values()) {
    if (pair.length === 2) {
      games.push({ week, homeTeamId: pair[0], awayTeamId: pair[1] })
    }
  }
  return games
}

/** Regular-season length from the league's playoff start. `0` means
 *  UNSET on Sleeper, not "no playoffs", so it falls back rather than
 *  producing a negative week count. */
function regularSeasonWeeksOf(playoffWeekStart?: number): number {
  const pws = Number(playoffWeekStart)
  return Number.isFinite(pws) && pws > 1 ? pws - 1 : 14
}

/**
 * Assemble the preseason board.
 *
 * Three fetches the league contract does not carry: current rosters
 * (the contract has teams but not who is ON them), the season
 * schedule, and last season's scores for the variance estimate. All
 * public, all small, and each optional — the deck degrades from
 * "ranking plus projected records" to "ranking" to nothing rather than
 * failing.
 */
async function buildBoard(args: {
  record: { league_name?: string | null; settings?: Record<string, unknown> | null }
  data: { leagueName: string; currentSeason: number; teams: { id: string }[] }
  baseline?: DraftBaseline
  rosterPositions?: string[]
  teamName: (teamId: string) => string
  teamVisual: (teamId: string) => BoardDeckTeam | undefined
  leagueId: string
  /** From the live league object. `0` means UNSET on Sleeper, not
   *  "no playoffs", which is why this is validated rather than used. */
  playoffWeekStart?: number
  /** The draft, for the "since draft night" movement figure. */
  picks?: { playerId: string; position: string; draftedByTeamId: string }[]
}): Promise<PresentDeck | null> {
  const { baseline, rosterPositions, leagueId } = args

  // IN-SEASON FIRST, and platform-neutral. All-play power needs only
  // `weeklyScores` and `standings`, both on the league contract, so
  // once games are played the board works for ESPN and Yahoo without
  // any of the Sleeper-specific fetches below. Computing this before
  // the preseason path is what lets those platforms skip them.
  const pointsData = args.data as unknown as LeagueDataH2HPoints
  const power = hasPlayedGames(pointsData) ? computePointsPowerScores(pointsData) : []
  const records = (pointsData.standings ?? []).map((st) => ({
    teamId: st.teamId,
    wins: st.catWins,
    losses: st.catLosses,
    ties: st.catTies,
  }))

  let previousPowerRank: ((teamId: string) => number | undefined) | undefined
  if (power.length >= 4 && (pointsData.weeklyScores?.length ?? 0) > 0) {
    const latest = Math.max(...pointsData.weeklyScores!.map((w) => w.week))
    const priorScores = pointsData.weeklyScores!.filter((w) => w.week < latest)
    if (priorScores.length > 0) {
      const prior = computePointsPowerScores({ ...pointsData, weeklyScores: priorScores })
      const byTeam = new Map(
        [...prior].sort((a, b) => b.score - a.score).map((r, i) => [r.teamId, i + 1]),
      )
      previousPowerRank = (teamId) => byTeam.get(teamId)
    }
  }

  // The preseason edition needs Sleeper's rosters, schedule and
  // projections, none of which exist for the other platforms. When
  // there are results, none of it is needed.
  if (!baseline || !rosterPositions?.length) {
    return power.length >= 4
      ? buildBoardDeck({
          leagueName: args.record.league_name || args.data.leagueName,
          season: args.data.currentSeason,
          strength: [],
          power,
          records,
          previousPowerRank,
          teamName: args.teamName,
          team: args.teamVisual,
        })
      : null
  }

  const rostersRes = await fetch(`https://api.sleeper.app/v1/league/${leagueId}/rosters`)
  if (!rostersRes.ok) return null
  const rosters = (await rostersRes.json()) as {
    roster_id: number
    players?: string[] | null
  }[]

  // Positions come from the projections payload, which already carries
  // them — so no second player lookup, and no name matching.
  const players: RosterPlayer[] = []
  for (const r of rosters) {
    for (const playerId of r.players ?? []) {
      players.push({
        playerId,
        position: baseline.positionOf(playerId) ?? '',
        teamId: String(r.roster_id),
      })
    }
  }
  const strength = rankRosterStrength(players, baseline.pointsOf, rosterPositions)
  if (power.length < 4 && strength.length < 4) return null

  // The schedule, for projected records. Sleeper publishes every week's
  // pairings before kickoff, so this works in preseason.
  const endWeek = Math.max(1, Math.min(18, regularSeasonWeeksOf(args.playoffWeekStart)))
  let schedule: ScheduledGame[] = []
  try {
    const weeks = await Promise.all(
      Array.from({ length: endWeek }, (_, i) =>
        fetch(`https://api.sleeper.app/v1/league/${leagueId}/matchups/${i + 1}`)
          .then((r) => (r.ok ? r.json() : []))
          .then((ms) => ({ week: i + 1, ms })),
      ),
    )
    schedule = weeks.flatMap(({ week, ms }) => pairSchedule(week, ms))
  } catch {
    // No schedule — the deck ranks rosters and skips records.
  }

  // Variance from the league's OWN prior season where there is one.
  let measuredSpread: number | undefined
  const previousLeagueId = (args.record.settings as Record<string, unknown> | null)
    ?.previous_league_id
  if (previousLeagueId) {
    try {
      const prior = await Promise.all(
        Array.from({ length: endWeek }, (_, i) =>
          fetch(`https://api.sleeper.app/v1/league/${previousLeagueId}/matchups/${i + 1}`)
            .then((r) => (r.ok ? r.json() : [])),
        ),
      )
      measuredSpread = weeklyScoreSpread(
        prior.flat().map((m: { points?: number }) => m?.points ?? 0),
      )
    } catch {
      // Falls back to the documented default spread.
    }
  }

  const projected = schedule.length
    ? projectSeason(
        strength.map((t) => ({ teamId: t.teamId, pointsPerWeek: t.pointsPerWeek })),
        schedule,
        measuredSpread,
      )
    : undefined

  // Where each team ranked on the roster it DRAFTED. The difference
  // from where it ranks now is what waivers did — preseason's honest
  // analogue of week-over-week movement, since there is no last week.
  let draftRank: ((teamId: string) => number | undefined) | undefined
  if (args.picks?.length) {
    const drafted = rankRosterStrength(
      args.picks.map<RosterPlayer>((p) => ({
        playerId: p.playerId,
        position: p.position,
        teamId: p.draftedByTeamId,
      })),
      baseline.pointsOf,
      rosterPositions,
    )
    const byTeam = new Map(drafted.map((t) => [t.teamId, t.rank]))
    draftRank = (teamId) => byTeam.get(teamId)
  }

  return buildBoardDeck({
    leagueName: args.record.league_name || args.data.leagueName,
    season: args.data.currentSeason,
    strength,
    projected,
    measuredSpread,
    power,
    records,
    previousPowerRank,
    teamName: args.teamName,
    team: args.teamVisual,
    formatLabel: baseline.formatLabel,
    playerName: baseline.nameOf,
    startingSlotCount: startingSlots(rosterPositions).length,
    draftRank,
  })
}

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  deck.value = null
  try {
    const uuid = route.params.leagueId
    if (typeof uuid !== 'string') throw new Error('No league in the URL.')
    await leaguesStore.ensureLeagueLoaded(uuid)
    const record = leaguesStore.leagues.find((l) => l.id === uuid)
    if (!record) throw new Error("This league couldn't be resolved.")

    const id = record.platform_league_id
    const data =
      record.platform === 'espn'
        ? await espnLeagueToCategoryData(id, {
            sport: espnSportFor(uuid, leaguesStore.leagues),
          })
        : record.platform === 'yahoo'
          ? await yahooLeagueToCategoryData(id)
          : await sleeperLeagueToCategoryData(id)

    const teamName = (teamId: string) =>
      data.teams.find((t) => t.id === teamId)?.name ?? `Team ${teamId}`

    const teamVisual = (teamId: string) => {
      const t = data.teams.find((x) => x.id === teamId)
      if (!t) return undefined
      return {
        name: t.name,
        avatarUrl: t.avatarUrl,
        avatarColor: t.avatarColor,
        ownerInitials: t.ownerInitials,
      }
    }

    // Which deck the URL asked for. This used to be ignored — every
    // route built the draft deck, so /present/board silently rendered
    // the draft. Adding a second deck is what surfaced it.
    const deckId = typeof route.params.deckId === 'string' ? route.params.deckId : 'draft'

    const points =
      data.format === 'h2h-points' ? (data as LeagueDataH2HPoints) : null

    // THE LIVE DECK, before anything else.
    //
    // The only deck not built from the issue, and deliberately so: by
    // Monday night the issue is hours old and these scores are minutes
    // old. Presenting the frozen version would read out numbers that
    // have already moved, which is the one thing a live deck exists
    // not to do.
    /* THE NIGHT DESK.
     *
     * Monday night, presented: upsets first, then what is still live,
     * decided games last. Built from `buildMondayDesk` — the same
     * function the page uses — so the deck and the page can never
     * disagree about who is still alive.
     *
     * The ranks come from the issue's own board rather than a fresh
     * power computation, for the reason the page gives: a board
     * recomputed here could put a team in a different place from the
     * one the reader just scrolled past.
     */
    if (deckId === 'monday' && points) {
      const issueForBoard = await assembleIssue({
        rules: await fetchLeagueRules(uuid),
        data: points,
        leagueName: record.league_name || data.leagueName,
        platform: record.platform,
        platformLeagueId: id,
        teamName,
        team: teamVisual,
      }).catch(() => null)
      const cards =
        issueForBoard?.sections.find((sec) => sec.id === 'power-rankings' || sec.id === 'the-field')
          ?.cards ?? []
      const board = new Map(cards.map((c) => [c.teamId, c.rank]))

      /* HYDRATE THE PROJECTIONS FIRST.
       *
       * `isDecided` reads `homeProjected`/`awayProjected` to tell a
       * finished game from one with players still to come. Sleeper's
       * raw matchups carry neither, so every game looks alive, nothing
       * looks decided, and the desk's split-week gate returns null —
       * which is exactly how this route first shipped saying "nothing
       * is in flight" on a Monday with three games live.
       *
       * The page does this lazily after first paint. A present route
       * has nothing to paint until the deck exists, so it waits. */
      let liveMatchups = points.currentWeekMatchups ?? []
      let pendingByTeam: Record<string, { name: string; points: number }[]> = {}
      const starters = points.currentWeekStarters
      if (starters && Object.keys(starters).length > 0) {
        try {
          const [schedule, projections] = await Promise.all([
            fetch(scheduleUrl(points.currentSeason)).then((r) => (r.ok ? r.json() : [])),
            fetch(projectionsUrl(Number(points.currentSeason))).then((r) => (r.ok ? r.json() : [])),
          ])
          const playing = teamsStillPlaying(
            Array.isArray(schedule) ? schedule : [],
            points.currentWeek,
          )
          const proj = Array.isArray(projections) ? projections : []
          liveMatchups = projectSides({
            matchups: liveMatchups,
            startersByTeam: starters,
            remainingFor: buildRemainingIndex(proj, playing),
          })
          const pendingOf = buildPendingIndex(proj, playing)
          for (const [teamId, ids] of Object.entries(starters)) {
            const waiting = (ids ?? [])
              .map((pid) => pendingOf(pid))
              .filter((x): x is { name: string; points: number } => !!x)
            if (waiting.length) pendingByTeam[teamId] = waiting
          }
        } catch {
          // Projections are an enrichment, not a precondition for the
          // rest of the route. Fall through on the raw matchups and let
          // the desk's own gate decide.
        }
      }

      const desk = buildMondayDesk({
        matchups: liveMatchups,
        stillToPlay: (tid: string) => pendingByTeam[tid],
        priorRank: board.size ? (tid: string) => board.get(tid) : undefined,
        fieldSize: board.size || undefined,
        recordOf: (tid: string) => {
          const st = (points.standings ?? []).find((r) => r.teamId === tid)
          return st ? { wins: st.catWins, losses: st.catLosses, ties: st.catTies } : undefined
        },
        teamName,
        team: teamVisual,
      })
      if (!desk) throw new Error('Nothing is in flight this week.')

      /* THIS SEASON'S series, and said so.
       *
       * `h2hRecords` is built from the current season's matchups only.
       * The all-time version needs a walk back through every previous
       * league id — ~140 requests — which is not something to do on a
       * route somebody opened to present from. So the clause says
       * "this season" rather than borrowing `describeSeries`, whose
       * wording claims all-time and would be a lie here. */
      const seriesBetween = (a: string, b: string): string | null => {
        const rec = (points.h2hRecords ?? []).find(
          (r) => r.teamId === a && r.opponentId === b,
        )
        // One meeting is a result, not a series.
        if (!rec || rec.meetings < 2) return null
        if (rec.wins === rec.losses) return `Level this season at ${rec.wins}-${rec.losses}`
        const [lead, w, l] =
          rec.wins > rec.losses ? [teamName(a), rec.wins, rec.losses] : [teamName(b), rec.losses, rec.wins]
        return `${lead} lead this season ${w}-${l}`
      }

      const night = buildMondayDeck({
        desk,
        week: points.currentWeek,
        leagueName: record.league_name || data.leagueName,
        leagueLogoUrl: points.leagueAvatarUrl,
        seriesBetween,
      })
      if (night) {
        deck.value = night
        loading.value = false
        return
      }
      throw new Error('Nothing is in flight this week.')
    }

    if (deckId === 'live' && points) {
      const live = buildLiveDeck({
        leagueName: record.league_name || data.leagueName,
        season: data.currentSeason,
        week: points.currentWeek,
        matchups: points.currentWeekMatchups ?? [],
        teamName,
        team: teamVisual,
      })
      if (live) {
        deck.value = deckFromIssue(live, { only: 'this-week', format, id: 'live' })
        loading.value = false
        return
      }
      throw new Error('Nothing is in flight this week.')
    }

    // The baseline for the value read AND the projected-roster grade.
    //
    // Sleeper's own ADP and season projections, both on the
    // projections endpoint. Matched on player_id, so there is no name
    // matching anywhere: 100% coverage on a real 140-pick draft where
    // the third-party source this replaced managed 98.6% and needed a
    // normalizer plus a special case for defenses. It is also the ADP
    // of the platform this league drafted on.
    //
    // Best-effort. A failure costs the value and roster slides and
    // nothing else; the factual slides stand on the pick list.
    let baseline: DraftBaseline | undefined
    let rosterPositions: string[] | undefined
    let playoffWeekStart: number | undefined
    let consensusRank: ((playerId: string) => number | undefined) | undefined
    const picks = [...(data.draft?.picks ?? [])]

    // WHETHER A HEADSHOT URL WILL RESOLVE.
    //
    // Faces come from Sleeper's CDN, which is keyed by Sleeper's own
    // player ids. A Sleeper league has them already; ESPN and Yahoo
    // only after the id bridge below has run and matched something.
    // Emitting URLs without that is a grid of 404s, so the deck is
    // told not to ask. Individual misses inside a bridged draft still
    // happen — Sleeper has no image for every player it projects — and
    // those fall back to initials at render.
    let idsAreSleeper = record.platform === 'sleeper'

    const FOOTBALL_PLATFORMS = ['sleeper', 'espn', 'yahoo']
    if (
      picks.length > 0 &&
      FOOTBALL_PLATFORMS.includes(record.platform) &&
      record.sport === 'football'
    ) {
      try {
        // Scoring settings decide WHICH series applies — a half-PPR
        // league read against PPR ADP misvalues every receiver, and
        // superflex moves quarterbacks further than either.
        //
        // Fetched rather than read from `leagues.settings`, which only
        // persists `previous_league_id`. Backfilling that column would
        // still leave every league connected before today without it;
        // this is ~2KB, public and unauthenticated, and always current.
        // Scoring format. Sleeper exposes its own settings; for ESPN
        // and Yahoo the league contract already carries the format, so
        // read it there rather than inventing a per-platform fetch.
        let scoring: SleeperScoring = 'half_ppr'
        if (record.platform === 'sleeper') {
          const lgRes = await fetch(`https://api.sleeper.app/v1/league/${id}`)
          if (lgRes.ok) {
            const lg = (await lgRes.json()) as {
              scoring_settings?: Record<string, unknown>
              roster_positions?: string[]
              settings?: { playoff_week_start?: number }
            }
            rosterPositions = lg.roster_positions
            playoffWeekStart = lg.settings?.playoff_week_start
            scoring = scoringFor(lg.scoring_settings, lg.roster_positions)
          }
        } else {
          // ESPN and Yahoo: reception scoring is not on the contract,
          // so this is an assumption and the deck's basis line says so.
          scoring = ASSUMED_SCORING
        }

        const res = await fetch(projectionsUrl(data.currentSeason))
        if (res.ok) {
          baseline = buildDraftBaseline(await res.json(), scoring) ?? undefined
        }

        // ESPN and Yahoo picks carry their own player ids, which
        // resolve to nothing against Sleeper's projections. Bridging
        // them costs the 15MB player blob — paid only by the platforms
        // that need it, never by Sleeper.
        if (baseline && record.platform !== 'sleeper') {
          const blobRes = await fetch(SLEEPER_PLAYERS_URL)
          if (blobRes.ok) {
            const bridge = buildPlayerIdBridge(
              await blobRes.json(),
              record.platform as BridgePlatform,
            )
            const result = bridgePicks(picks, bridge)
            picks.length = 0
            picks.push(...result.picks)
            if (result.bridged === 0) baseline = undefined
            else idsAreSleeper = true
          } else {
            // No bridge means every graded slide would be empty. Better
            // to fall through to the factual deck than to publish a
            // draft where nobody reached or fell.
            baseline = undefined
          }
        }
      } catch {
        // Falls through to search_rank below.
      }
    }

    // Fallback only. Sleeper publishes `search_rank` inside its full
    // player blob (~15MB), far past the localStorage quota the service
    // cache uses — so fetch it directly, keep the handful of ranks this
    // draft needs, and let the rest be garbage collected.
    if (!baseline && picks.length > 0 && record.platform === 'sleeper') {
      try {
        const res = await fetch('https://api.sleeper.app/v1/players/nfl')
        if (res.ok) {
          const blob = (await res.json()) as Record<string, { search_rank?: unknown }>
          const ranks = new Map<string, number>()
          for (const p of picks) {
            const r = blob[p.playerId]?.search_rank
            if (typeof r === 'number') ranks.set(p.playerId, r)
          }
          if (ranks.size > 0) consensusRank = (id) => ranks.get(id)
        }
      } catch {
        // Offline or rate-limited — the deck degrades to its factual
        // slides rather than failing to build.
      }
    }

    // ISSUE SECTIONS NEXT. Any `:deckId` matching a section of the
    // assembled issue is presented from that issue, so the deck and
    // the page cannot describe the same week differently. The legacy
    // decks below remain the fallback for ids the issue does not cover
    // — nothing breaks mid-migration.
    // Bespoke decks below own these ids outright, and assembling the
    // issue to discover that costs a preseason league the 3MB
    // projections payload, the roster fetch and fourteen weeks of
    // matchups — on the exact route the reader chose to open. The
    // issue would then be discarded a few lines down.
    const BESPOKE = ['draft', 'board', 'wire']
    const issue = points && !BESPOKE.includes(deckId)
      ? await assembleIssue({
          rules: await fetchLeagueRules(uuid),
          data: points,
          leagueName: record.league_name || data.leagueName,
          platform: record.platform,
          platformLeagueId: id,
          teamName,
          team: teamVisual,
        }).catch(() => null)
      : null

    if (issue) {
      const wanted = issue.sections.some((s) => s.id === deckId) ? deckId : undefined
      const fromIssue = deckFromIssue(issue, {
        only: wanted,
        format,
      })
      if (fromIssue && (wanted || deckId === 'issue')) {
        deck.value = fromIssue
        loading.value = false
        return
      }
    }

    if (deckId === 'wire') {
      deck.value = buildWireDeck({
        leagueName: record.league_name || data.leagueName,
        season: data.currentSeason,
        transactions: (data as unknown as LeagueDataH2HPoints).transactions,
        teamName,
        team: teamVisual,
      })
    } else if (deckId === 'board') {
      deck.value = await buildBoard({
        record,
        data,
        baseline,
        rosterPositions,
        teamName,
        teamVisual,
        leagueId: id,
        playoffWeekStart,
        picks,
      })
    } else {
      deck.value = buildDraftDeck({
        playerImage: idsAreSleeper
          ? (playerId) =>
              playerHeadshotUrl({ platform: 'sleeper', sport: 'nfl', playerId })
          : undefined,
        leagueName: record.league_name || data.leagueName,
        season: data.currentSeason,
        picks,
        teamName,
        baseline,
        rosterPositions,
        consensusRank,
        team: teamVisual,
      })
    }
  } catch (err) {
    error.value = (err as Error).message || 'Something went wrong.'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void load()
  // Focus the container so arrow keys work without a click first.
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>('.present')?.focus()
  })
})

// Rebuild on deckId too: the picker moves between decks without
// changing the league, and watching only the league left the previous
// deck on screen.
watch(() => [route.params.leagueId, route.params.deckId], () => void load())
</script>

<style scoped>
.present {
  position: fixed;
  inset: 0;
  background: oklch(0.06 0.014 90);
  color: oklch(0.97 0.005 90);
  font-family: 'Barlow', sans-serif;
  display: flex;
  flex-direction: column;
  outline: none;
  overflow: hidden;
}

.present-progress {
  height: 3px;
  background: oklch(0.16 0.015 90);
  flex: 0 0 auto;
}
.present-progress-fill {
  display: block;
  height: 100%;
  background: oklch(0.78 0.18 92);
  transition: width 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.present-chrome {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 24px;
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.76rem;
  font-weight: 700;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: oklch(0.52 0.010 90);
}
.present-chrome-deck { color: oklch(0.78 0.18 92); }
.present-chrome-exit {
  margin-left: auto;
  color: oklch(0.60 0.010 90);
  text-decoration: none;
  position: relative;
  z-index: 3;
}
.present-chrome-exit:hover { color: oklch(0.95 0.005 90); }

.present-stage {
  flex: 1 1 auto;
  display: grid;
  place-items: center;
  padding: 3vh 6vw;
  min-height: 0;
  /* Last resort on a short window: the content stays reachable rather
     than being clipped at the fold. */
  overflow-y: auto;
}

.slide {
  width: min(1100px, 100%);
  display: flex;
  flex-direction: column;
  gap: 18px;
}

/* Cold open + sign-off are centred; content slides are left-aligned so
   long headlines do not wander line to line. */
.slide-cold, .slide-signoff { text-align: center; align-items: center; }

.cold-brand, .signoff-brand {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.28em;
  text-transform: uppercase;
  color: oklch(0.55 0.010 90);
  margin: 0;
}
.cold-title {
  font-weight: 900;
  font-size: clamp(2.6rem, 7vw, 5.6rem);
  letter-spacing: -0.035em;
  line-height: 0.95;
  margin: 0;
  text-wrap: balance;
}
.cold-sub {
  font-weight: 900;
  font-size: clamp(1.4rem, 3vw, 2.4rem);
  letter-spacing: -0.02em;
  color: oklch(0.78 0.18 92);
  margin: 0;
}
.cold-meta {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.95rem;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: oklch(0.55 0.010 90);
  margin: 0;
}

.slide-eyebrow {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.82rem;
  font-weight: 800;
  letter-spacing: 0.20em;
  text-transform: uppercase;
  color: oklch(0.70 0.27 350);
  margin: 0;
}
.slide-list .slide-headline { font-size: clamp(1.6rem, 3.6vw, 2.9rem); }
.slide-support-tight { font-size: clamp(0.85rem, 1.2vw, 1rem); margin-bottom: 2px; }
.slide-headline {
  font-weight: 900;
  font-size: clamp(2rem, 5.4vw, 4.4rem);
  letter-spacing: -0.03em;
  line-height: 1.02;
  margin: 0;
  text-wrap: balance;
}
.slide-support {
  font-size: clamp(1rem, 1.8vw, 1.4rem);
  line-height: 1.5;
  color: oklch(0.72 0.008 90);
  margin: 0;
  max-width: 46ch;
}

.slide-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  list-style: none;
  padding: 0;
  margin: 10px 0 0;
}
.slide-chip {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px 20px;
  border-radius: 12px;
  border: 1px solid oklch(0.22 0.015 90);
  background: oklch(0.09 0.014 90);
}
.slide-chip-value {
  font-weight: 900;
  font-size: 1.7rem;
  letter-spacing: -0.02em;
}
.slide-chip-label {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: oklch(0.55 0.010 90);
}


/* ── TEAM CARD ──────────────────────────────────────────────────────
   One team per slide. The rank is the largest thing on screen: it is
   the reason the slide exists, and in a countdown the room is tracking
   it more than the name. */
.slide-team { display: flex; flex-direction: column; gap: 18px; }
/*
 * The team's own colour behind its card.
 *
 * A wash rather than a fill, and at low opacity on purpose: these are
 * user-uploaded avatar colours, so a card has to stay readable whether
 * the team picked navy or highlighter yellow. Bleeding it from one
 * corner and fading to nothing keeps the type on near-black — where
 * the contrast is known — while still making each team's slide
 * unmistakably theirs as the deck advances.
 *
 * Sits on ::before with the content above it, so no text ever inherits
 * the tint.
 */
.slide-team.has-team-color::before {
  content: '';
  /* Fixed, not absolute: the slide sits inside a width-constrained
     stage, so an absolutely-positioned wash ended at the content edge
     and left a hard vertical seam down a full-screen presentation. */
  position: fixed;
  inset: 0;
  /* The stored value is a comma-separated pair of gradient stops, so
     it is used AS a gradient rather than parsed into a single colour —
     no string handling, and a two-tone team reads as two-tone. */
  background: linear-gradient(135deg, var(--team-wash));
  opacity: 0.3;
  /* Faded out with a mask so the colour is dense in one corner and
     gone by the time it reaches the copy. */
  -webkit-mask-image: radial-gradient(60% 75% at 8% 22%, #000 0%, transparent 75%);
  mask-image: radial-gradient(60% 75% at 8% 22%, #000 0%, transparent 75%);
  pointer-events: none;
  z-index: 0;
}
.slide-team.has-team-color { position: relative; }
.slide-team > * { position: relative; z-index: 1; }
.team-head { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
.team-rank {
  font-size: clamp(3.5rem, 8vw, 6rem);
  font-weight: 800;
  line-height: 0.85;
  letter-spacing: -0.03em;
  color: oklch(0.85 0.17 92);
}
.team-rank-of {
  font-size: 0.82rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: oklch(0.62 0.01 90);
  align-self: flex-end;
  margin-left: -8px;
  padding-bottom: 6px;
}
.team-logo {
  width: 64px; height: 64px; border-radius: 16px;
  display: grid; place-items: center; overflow: hidden; flex: none;
}
.team-logo-img { width: 100%; height: 100%; object-fit: cover; }
.team-logo-initials { font-weight: 700; font-size: 1.2rem; }
.team-identity { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.team-name {
  font-size: clamp(1.6rem, 3.4vw, 2.6rem);
  font-weight: 800; line-height: 1.05; margin: 0;
  letter-spacing: -0.02em;
}
.team-meta { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.team-tier {
  font-size: 0.72rem; letter-spacing: 0.16em; text-transform: uppercase;
  padding: 4px 10px; border-radius: 999px;
  border: 1px solid oklch(0.3 0.02 90); color: oklch(0.78 0.01 90);
}
.team-move {
  font-size: 0.78rem; letter-spacing: 0.06em; font-weight: 600;
}
.team-move[data-dir='up'] { color: oklch(0.78 0.17 145); }
.team-move[data-dir='down'] { color: oklch(0.68 0.19 25); }
.team-stat { display: flex; align-items: baseline; gap: 12px; margin: 0; }
.team-stat-value {
  font-size: clamp(2.4rem, 5.5vw, 4rem);
  font-weight: 800; line-height: 1; letter-spacing: -0.02em;
}
.team-stat-label {
  font-size: 0.86rem; color: oklch(0.65 0.01 90);
  letter-spacing: 0.04em;
}
/* The grade, taking the space the rank held. Same gold and same
   optical weight — it is the hero of this deck the way the rank is the
   hero of the board. */
.team-grade {
  font-size: clamp(4rem, 9vw, 7rem);
  font-weight: 800;
  line-height: 0.82;
  letter-spacing: -0.04em;
  color: oklch(0.85 0.17 92);
  flex: none;
}
.team-place,
.team-slot {
  font-size: 0.78rem;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: oklch(0.62 0.01 90);
}
.team-slot::before { content: '· '; }

/* Their first three picks. */
.team-players {
  list-style: none; padding: 0; margin: 0;
  display: flex; gap: 22px; flex-wrap: wrap;
}
.team-player {
  display: grid;
  grid-template-columns: auto 1fr;
  grid-template-areas: 'face name' 'face sub';
  align-items: center;
  column-gap: 10px;
  min-width: 0;
}
.team-player-face {
  grid-area: face;
  width: 52px; height: 52px; border-radius: 50%;
  display: grid; place-items: center; overflow: hidden; flex: none;
  background: oklch(0.26 0.02 90);
  border: 1px solid oklch(0.34 0.02 90);
}
.team-player-face.is-large { width: 76px; height: 76px; }
.team-player-img { width: 100%; height: 100%; object-fit: cover; }
.team-player-initials {
  font-weight: 700; font-size: 0.9rem; color: oklch(0.72 0.01 90);
}
.team-player-face.is-large .team-player-initials { font-size: 1.3rem; }
.team-player-name {
  grid-area: name;
  font-weight: 650; font-size: 1rem; line-height: 1.15;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.team-player-sub {
  grid-area: sub;
  font-size: 0.8rem; color: oklch(0.62 0.01 90);
  font-variant-numeric: tabular-nums;
}

/* The one pick they'll be asked about. */
.team-highlight {
  display: flex; align-items: center; gap: 16px;
  padding: 12px 16px 12px 12px;
  border-radius: 14px;
  border: 1px solid oklch(0.3 0.02 90);
  background: oklch(0.21 0.01 90);
  align-self: flex-start;
  max-width: 62ch;
}
.team-highlight-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.team-highlight-tag {
  font-size: 0.68rem; letter-spacing: 0.18em; text-transform: uppercase;
  font-weight: 700;
}
.team-highlight-tag[data-kind='steal'] { color: oklch(0.78 0.17 145); }
.team-highlight-tag[data-kind='reach'] { color: oklch(0.72 0.19 40); }
.team-highlight-name { font-size: 1.25rem; font-weight: 750; line-height: 1.1; }
.team-highlight-sub { font-size: 0.86rem; color: oklch(0.66 0.01 90); }

.team-notes {
  list-style: none; padding: 0; margin: 0;
  display: flex; flex-direction: column; gap: 8px;
  max-width: 62ch;
}
.team-note {
  font-size: 0.98rem; line-height: 1.5; color: oklch(0.72 0.01 90);
  padding-left: 14px; border-left: 2px solid oklch(0.28 0.02 90);
}

.list-rows {
  list-style: none;
  padding: 0;
  margin: 8px 0 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}
/* Long lists: tighter rows and a smaller logo, so a ten-team grade
   sheet fits on one screen without scrolling. */
/*
 * Long lists run in two columns rather than one tall one.
 *
 * A ten-team grade sheet does not fit a laptop viewport in a single
 * column, and the countdown reveals worst-to-best — so the rows that
 * overflowed were precisely the ones the slide exists to show. The
 * presenter reached the end of their own reveal and the winner was
 * off screen.
 *
 * `grid-auto-flow: column` with a fixed row count fills DOWN the first
 * column and then down the second, which keeps reading order and keeps
 * the reveal order: rows appear in sequence, the last one lands bottom
 * right, and every row stays on screen once revealed.
 */
.list-rows.is-split {
  display: grid;
  grid-auto-flow: column;
  grid-template-rows: repeat(var(--rows-per-column, 5), auto);
  grid-auto-columns: 1fr;
  column-gap: 14px;
}
/* One column again when there is no width to split into — two columns
   on a phone would make every row too narrow to read. */
@media (max-width: 900px) {
  .list-rows.is-split {
    display: flex;
    flex-direction: column;
  }
}
.list-rows.is-dense { gap: 4px; }
.list-rows.is-dense .list-row { padding: 8px 14px; gap: 12px; }
.list-rows.is-dense .list-label { font-size: 1.02rem; }
.list-rows.is-dense .list-sub { font-size: 0.68rem; }
.list-rows.is-dense .list-value { font-size: 1.1rem; }
.list-rows.is-dense .list-logo { width: 28px; height: 28px; border-radius: 7px; }
.list-rows.is-dense .list-lead { min-width: 52px; font-size: 0.86rem; }
.list-row {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 14px 18px;
  border-radius: 12px;
  background: oklch(0.09 0.014 90);
  border: 1px solid oklch(0.18 0.015 90);
  transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1),
              transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}
/* Hidden rows keep their space so the list does not jump as it fills. */
.list-row.is-hidden { opacity: 0; transform: translateY(6px); }
@media (prefers-reduced-motion: reduce) {
  .list-row { transition: opacity 120ms linear; }
  .list-row.is-hidden { transform: none; }
}
.list-lead {
  flex: 0 0 auto;
  min-width: 64px;
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.95rem;
  font-weight: 800;
  letter-spacing: 0.10em;
  text-transform: uppercase;
  color: oklch(0.78 0.18 92);
}
.list-logo {
  flex: 0 0 auto;
  width: 38px; height: 38px;
  border-radius: 9px;
  display: grid; place-items: center;
  overflow: hidden;
  background: oklch(0.18 0.015 90);
}
.list-logo-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.list-logo-initials {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.8rem; font-weight: 800; letter-spacing: 0.06em;
  color: oklch(0.97 0.005 90);
}
.list-copy { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.list-label { font-size: 1.25rem; font-weight: 700; letter-spacing: -0.01em; }
.list-sub {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.78rem;
  letter-spacing: 0.10em;
  text-transform: uppercase;
  color: oklch(0.55 0.010 90);
}
.list-value { flex: 0 0 auto; font-weight: 900; font-size: 1.35rem; letter-spacing: -0.02em; }

.signoff-headline {
  font-weight: 900;
  font-size: clamp(2.4rem, 6vw, 5rem);
  letter-spacing: -0.03em;
  line-height: 1;
  margin: 0;
}
.signoff-sub { font-size: 1.2rem; color: oklch(0.72 0.008 90); margin: 0; }
.signoff-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: center;
  margin-top: 8px;
  position: relative;
  z-index: 3;
}
.signoff-action {
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.86rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  padding: 11px 22px;
  border-radius: 999px;
  cursor: pointer;
  text-decoration: none;
  border: 1px solid oklch(0.30 0.015 90);
  background: transparent;
  color: oklch(0.92 0.005 90);
}
.signoff-action:hover { border-color: oklch(0.78 0.18 92 / 0.6); }
.signoff-action-primary {
  background: oklch(0.78 0.18 92);
  border-color: oklch(0.78 0.18 92);
  color: oklch(0.12 0.012 90);
}
.signoff-action-primary:hover { filter: brightness(1.06); }

/* Invisible half-screen tap targets. A presenter on a shared screen
   should not have to aim. */
.present-tap {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 50%;
  background: transparent;
  border: none;
  cursor: pointer;
  z-index: 1;
}
.present-tap-prev { left: 0; cursor: w-resize; }
.present-tap-next { right: 0; cursor: e-resize; }

.present-hint {
  flex: 0 0 auto;
  display: flex;
  justify-content: space-between;
  padding: 12px 24px 16px;
  font-family: 'Barlow Condensed', sans-serif;
  font-size: 0.74rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: oklch(0.40 0.010 90);
  position: relative;
  z-index: 2;
  pointer-events: none;
}

.present-msg {
  margin: auto;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 24px;
}
.present-msg-head { font-weight: 900; font-size: 1.6rem; margin: 0; }
.present-msg-body { color: oklch(0.65 0.010 90); margin: 0; max-width: 46ch; }
.present-exit {
  margin-top: 10px;
  color: oklch(0.78 0.18 92);
  font-family: 'Barlow Condensed', sans-serif;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  font-weight: 700;
  text-decoration: none;
}

/* ── SPOTLIGHT ──────────────────────────────────────────────────────
   One item, alone. Sized to read at arm's length on a phone, which is
   where a social clip is watched. */
.slide-spot { display: flex; flex-direction: column; gap: 16px; align-items: flex-start; }
.spot-art {
  width: 148px; height: 148px; border-radius: 28px;
  display: grid; place-items: center; overflow: hidden; flex: none;
}
.spot-face { width: 100%; height: 100%; object-fit: cover; }
.spot-initials { font-size: 2.2rem; font-weight: 800; }
.spot-title {
  font-size: clamp(2rem, 5vw, 3.4rem);
  font-weight: 800; line-height: 1.02; letter-spacing: -0.02em; margin: 0;
}
.spot-sub { font-size: 1.05rem; color: oklch(0.66 0.01 90); margin: 0; }
.spot-stat { display: flex; align-items: baseline; gap: 10px; margin: 4px 0 0; }
.spot-stat-value {
  font-size: clamp(2.6rem, 6vw, 4.4rem);
  font-weight: 800; line-height: 1; color: oklch(0.85 0.17 92);
}
.spot-stat-label {
  font-size: 0.78rem; letter-spacing: 0.14em; text-transform: uppercase;
  color: oklch(0.62 0.01 90);
}

/* ── VERTICAL (9:16 social) ─────────────────────────────────────────
   Laid out against the 1080x1920 guide:

     head circle   x60  y220   330px   — WE DO NOT DRAW THIS. The
                                         presenter's camera sits here,
                                         so the top 550px stays empty.
     the slide     x60  y610   870x930 — everything we render
     icon rail     right 150px          — covered by the app's UI
     caption       bottom 380px         — covered by caption + username

   Percentages, not pixels, so it holds at any 9:16 size — a phone, a
   1080x1920 window, an OBS canvas. Percentages of the FRAME, and the
   slide box then sizes its own type, because viewport units would size
   against the window rather than the safe area and be wrong in both. */
/* ── EXPORT LAYOUT ─────────────────────────────────────────────
   The old view was one slide filling the viewport. This one is every
   slide at once, each a true 1080x1920 that is only SCALED for preview
   — capture reads the real element, so what ships is not whatever size
   the window happened to be. */
.present.is-export {
  position: static;
  min-height: 100vh;
  overflow: auto;
  display: block;
  padding-bottom: 80px;
}
.present.is-export .present-chrome {
  position: sticky; top: 0; z-index: 10;
  background: oklch(0.06 0.014 90 / 0.94);
  backdrop-filter: blur(8px);
}
.present-export-btn {
  font: inherit; font-weight: 700; font-size: 0.9rem;
  padding: 9px 18px; border-radius: 999px; cursor: pointer;
  background: oklch(0.85 0.17 92); color: oklch(0.18 0.02 90);
  border: none;
}
.present-export-btn:disabled { opacity: 0.55; cursor: default; }
.present-note {
  margin: 12px auto; max-width: 900px; padding: 0 20px;
  font-size: 0.92rem; color: oklch(0.72 0.01 90);
}
.present-note[data-tone='bad'] { color: oklch(0.72 0.19 40); }

.sheet {
  display: flex; flex-wrap: wrap; gap: 40px;
  justify-content: center; align-items: flex-start;
  padding: 28px 20px;
}
/* ── PRESENTING ─────────────────────────────────────────────────
   Its own class names, deliberately.

   The first attempt reused `.sheet-item` and `.frame` and tried to
   beat them with !important — `flex: 0 0 259px`, `overflow: hidden`
   and a -1459px bottom margin are all tuned for a grid of shrunken
   portrait thumbnails, and every one of them had to be undone. Three
   !importants in a row is the sign you are fighting a layout built
   for something else, so presenting now shares no rules with the
   sheet and inherits none of its assumptions.

   Landscape, because this is presented to a room over video: a 9:16
   slide on a 16:9 screen fills a third of the width however well it
   is scaled. Export keeps the portrait frame — those cards are for
   phones. */
.stage {
  position: fixed; inset: 0; z-index: 60;
  display: grid; place-items: center;
  background: #000;
  cursor: pointer;
}
.stage-item {
  margin: 0;
  width: calc(1920px * var(--stage-scale, 1));
  height: calc(1080px * var(--stage-scale, 1));
  display: grid; place-items: center;
}
.stage-frame {
  position: relative;
  width: 1920px; height: 1080px;
  background: oklch(0.06 0.014 90);
  overflow: hidden;
  transform: scale(var(--stage-scale, 1));
  transform-origin: center;
}
.stage-bar {
  position: fixed; z-index: 61; left: 50%; bottom: 22px;
  transform: translateX(-50%);
  display: flex; align-items: center; gap: 14px;
  padding: 8px 14px; border-radius: 999px;
  background: oklch(0.18 0.01 90 / 0.86);
  border: 1px solid oklch(0.32 0.02 90);
}
.stage-nav, .stage-exit {
  background: none; border: 0; cursor: pointer;
  font-family: 'Barlow Condensed', sans-serif; font-weight: 800;
  letter-spacing: 0.1em; text-transform: uppercase;
  color: oklch(0.90 0.01 90); font-size: 1rem; padding: 0 6px;
}
.stage-nav:disabled { opacity: 0.3; cursor: default; }
.stage-exit { color: oklch(0.85 0.17 92); }
.stage-count {
  font-family: 'Barlow Condensed', sans-serif; font-weight: 800;
  font-size: 0.9rem; letter-spacing: 0.14em; color: oklch(0.62 0.01 90);
}
.stmt-crests {
  display: flex; align-items: center; justify-content: center;
  gap: 40px; margin-bottom: 56px;
}
.stmt-crest {
  width: 160px; height: 160px; border-radius: 34px; overflow: hidden;
  display: grid; place-items: center; flex: none;
  background: oklch(0.20 0.02 90);
  font-family: 'Barlow Condensed', sans-serif; font-weight: 900;
  font-size: 54px; color: oklch(0.72 0.01 90);
}
.stmt-crest img { width: 100%; height: 100%; object-fit: cover; }
.cold-crest {
  width: 300px; height: 300px; object-fit: contain;
  border-radius: 48px; margin: 0 auto 48px; display: block;
}
.present-go-btn {
  background: oklch(0.85 0.17 92); color: oklch(0.15 0.02 90);
  border: 0; border-radius: 999px; cursor: pointer;
  font-family: 'Barlow Condensed', sans-serif; font-weight: 800;
  font-size: 0.85rem; letter-spacing: 0.12em; text-transform: uppercase;
  padding: 0.4rem 1rem; margin-left: auto;
}
.sheet-item { margin: 0; }
/* The frame is full size; the wrapper shrinks it visually. Width and
   height are set explicitly so the shrunken box does not leave a
   1920px hole in the layout. */
.frame {
  position: relative;
  width: 1080px; height: 1920px;
  transform: scale(0.24);
  transform-origin: top left;
  background: oklch(0.06 0.014 90);
  overflow: hidden;
  border-radius: 6px;
}
/* Explicit basis: a flex item sizes to CONTENT by default, and the
   content here is a 1080px-wide frame that only LOOKS small. */
.sheet-item { flex: 0 0 259px; width: 259px; overflow: hidden; }
.sheet-item > .frame { margin-bottom: -1459px; }  /* 1920 * (1 - 0.24) */
.sheet-cap {
  display: flex; align-items: center; gap: 10px;
  margin-top: 10px; font-size: 0.8rem; color: oklch(0.62 0.01 90);
}
.sheet-num { font-variant-numeric: tabular-nums; opacity: 0.7; }
.sheet-name {
  flex: 1; min-width: 0; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis;
}
.sheet-one {
  font: inherit; font-size: 0.75rem; padding: 3px 10px;
  border-radius: 999px; cursor: pointer;
  background: transparent; color: oklch(0.80 0.01 90);
  border: 1px solid oklch(0.32 0.02 90);
}

/* The old single-slide sizing. Neutralised under .is-export so the
   frames above can set their own box. */
.present.is-export.is-vertical { aspect-ratio: auto; max-height: none; margin-inline: 0; }
.present.is-export .present-stage { position: absolute; }

.present.is-vertical { aspect-ratio: 9 / 16; margin-inline: auto; max-height: 100vh; }

/* Chrome would land in the icon rail and the caption strip, both of
   which the app covers. It is also not for the audience — the reader
   of a TikTok has no keyboard. */
.present.is-vertical .present-chrome,
.present.is-vertical .present-hint,
.present.is-vertical .present-progress { display: none; }

.present.is-vertical .present-stage {
  position: absolute;
  left: 5.55%;              /* x60  / 1080 */
  top: 31.77%;              /* y610 / 1920 */
  width: 80.55%;            /* 870  / 1080 */
  height: 48.44%;           /* 930  / 1920 */
  padding: 0;
  place-items: start;
  overflow: hidden;         /* the box is the box; nothing may spill */
}
.present.is-vertical .slide { width: 100%; }

/* Type sizes relative to the BOX, not the window. `vw` here would
   measure the whole frame and overshoot by a quarter. */
.present.is-vertical .slide-headline,
.present.is-vertical .spot-title { font-size: clamp(1.9rem, 4.4cqw, 3.2rem); }
.present.is-vertical .cold-title { font-size: clamp(2.2rem, 5.4cqw, 3.8rem); }
.present.is-vertical .team-rank { font-size: clamp(2rem, 7cqw, 5rem); }
.present.is-vertical .team-grade { font-size: clamp(2.4rem, 11cqw, 6rem); }

/* EVERYTHING ON THIS CARD IS CONTAINER-RELATIVE.
   The 870x930 box is a DESIGN size; on screen the frame is sized to
   the window, so the real box is often ~550px wide. `vw` measures the
   window and `px` does not scale at all — either one oversizes as the
   box shrinks, which is what pushed the card off its own safe area.
   `cqw` is the only unit here that tracks the box. */
.present.is-vertical .team-name { font-size: clamp(1.1rem, 5cqw, 2.4rem); }
.present.is-vertical .team-stat-value { font-size: clamp(1.6rem, 7.5cqw, 4rem); }
.present.is-vertical .team-stat-label,
.present.is-vertical .team-place,
.present.is-vertical .team-slot { font-size: clamp(0.62rem, 2cqw, 0.86rem); }
.present.is-vertical .team-logo { width: 11cqw; height: 11cqw; border-radius: 2.5cqw; }
.present.is-vertical .team-head { gap: 3cqw; }
.present.is-vertical .team-note { font-size: clamp(0.72rem, 2.4cqw, 0.98rem); }

/* VERTICAL STACKS THE FACES rather than dropping them.
   Three faces SIDE BY SIDE do not work here — the box is nearly
   square, so each would get a third of the width and none would read
   at arm's length. One per row does, and the tall box has the height
   spare. The picks are the point of the card; losing them to save
   space was solving the wrong problem. */
.present.is-vertical .team-players { flex-direction: column; gap: 1.6cqw; width: 100%; }
.present.is-vertical .team-player { width: 100%; column-gap: 3cqw; }
.present.is-vertical .team-player-face { width: 12cqw; height: 12cqw; }
.present.is-vertical .team-player-name { font-size: clamp(0.82rem, 3cqw, 1.15rem); }
.present.is-vertical .team-player-sub { font-size: clamp(0.66rem, 2.2cqw, 0.9rem); }
.present.is-vertical .team-highlight {
  /* Was 62ch, which is measured in the ROOT font and so ignored the
     box entirely — the card ran off the safe area and the platform
     clipped the basis mid-word. */
  max-width: 100%;
  width: 100%;
  box-sizing: border-box;
  gap: 3cqw;
  padding: 2.5cqw;
}
.present.is-vertical .team-player-face.is-large { width: 17cqw; height: 17cqw; }
.present.is-vertical .team-highlight-tag { font-size: clamp(0.58rem, 1.9cqw, 0.7rem); }
.present.is-vertical .team-highlight-name { font-size: clamp(1rem, 4.2cqw, 1.6rem); }
.present.is-vertical .team-highlight-sub {
  font-size: clamp(0.68rem, 2.3cqw, 0.9rem);
  /* The basis can be long — "6 rds ahead of Sleeper half-PPR ADP" —
     and a clipped basis is worse than a wrapped one, because the
     figure above it stops being checkable. */
  overflow-wrap: anywhere;
}
/* Chips are the first thing to go if the card still runs long: they
   are context, and the grade, the pick and the twist are the claim. */
.present.is-vertical .slide-team .slide-chips { display: none; }
/* Last resort. The stage clips silently, so a card that still runs
   long would lose its bottom line with no sign it had. */
.present.is-vertical .slide-team { gap: 2.5cqw; }
.present.is-vertical .present-stage { container-type: inline-size; }

/* One column: the box is nearly square (870x930), so the two-column
   split that rescued a 1440x820 window would make every row too narrow
   to read on a phone. */
.present.is-vertical .list-rows.is-split {
  display: flex;
  flex-direction: column;
}
.present.is-vertical .present-tap { display: block; }
</style>
