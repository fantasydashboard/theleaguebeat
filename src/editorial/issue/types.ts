/**
 * The Issue — one week, one ordered set of sections.
 *
 * WHY THIS LAYER EXISTS. The Issue page and present mode were about to
 * become two implementations of the same week. The decks
 * (`buildDraftDeck`, `buildBoardDeck`, `buildWireDeck`) each assemble
 * their own narrative from the shared facts modules; a page that did
 * the same would be a third assembly, and within a month one of them
 * would say a team won the draft while another said it did not.
 *
 * So the week is assembled ONCE, here, into sections. The page renders
 * sections as blocks; present mode renders the same sections as
 * slides. Adding a section adds a slide, for free and in agreement.
 *
 * This sits BESIDE the facts modules rather than above them. It does
 * no arithmetic — every number arrives already computed by
 * `rosterStrength`, `draftValue`, `projectedSeason`, `wireFacts` and
 * the rest. A calculation appearing in this file is a signal it
 * belongs in one of those.
 */

/**
 * One finished (or in-flight) game, in the shape the Issue consumes.
 *
 * WHY THIS EXISTS. A points league reports `homePoints / awayPoints`; a
 * category league reports `homeCatWins / awayCatWins / ties`. Every
 * section downstream wants the same three facts out of either — who
 * won, by how much, and was it close — so normalising here means no
 * section ever has to ask what sport it is describing.
 *
 * `render` is the one thing that does differ, and it is a PRESENTATION
 * fact rather than a sport one: 151.9 wants a decimal and a dash,
 * 7-3-1 wants a record. Sections branch on that, which keeps the
 * branch where it belongs — in formatting — instead of spreading a
 * sport check through the editorial logic.
 */
export interface IssueResult {
  id: string
  homeTeamId: string
  awayTeamId: string
  status: 'upcoming' | 'live' | 'final'
  /** What each side put up: points scored, or categories won. */
  homeScore: number
  awayScore: number
  /** How the figures should be written. */
  render: 'points' | 'categories'
  /** Categories neither side won. Only meaningful when render is
   *  'categories' — a points game cannot tie a component. */
  ties?: number
}

/**
 * The scoreline, written the way its sport writes it.
 *
 * Points: "151.9 – 142.0". Categories: "7-3-1", which is one figure
 * rather than two because that is how a category week is quoted.
 */
export function formatResultScore(r: IssueResult): string {
  const hi = Math.max(r.homeScore, r.awayScore)
  const lo = Math.min(r.homeScore, r.awayScore)
  if (r.render === 'categories') {
    return r.ties ? `${hi}-${lo}-${r.ties}` : `${hi}-${lo}`
  }
  // ROUND BEFORE FORMATTING, both steps, deliberately. `toFixed(1)`
  // alone disagrees with round-then-fix on every exact half: 151.95
  // has no float representation, lands a hair below, and prints
  // "151.9" where the rest of the product prints "152.0". Measured at
  // 1,000 disagreements between 0 and 250 at hundredth steps. The
  // scoreline has to match the margin beside it.
  const r1 = (n: number) => Math.round(n * 10) / 10
  return `${r1(hi).toFixed(1)} – ${r1(lo).toFixed(1)}`
}

/**
 * The margin, as a clause. "by 31.7" reads right for points; a
 * category week is won by a count of categories, so it says so.
 */
export function formatResultMargin(r: IssueResult): string {
  const margin = Math.abs(r.homeScore - r.awayScore)
  if (margin === 0) return 'Tied'
  if (r.render === 'categories') {
    return `by ${margin} categor${margin === 1 ? 'y' : 'ies'}`
  }
  return `by ${Math.round(margin * 10) / 10}`
}

/** One piece of a scenario line: plain words around a bold team name. */
export interface ScenarioPart {
  before?: string
  team?: string
  after?: string
}

/** "Clinches a playoff spot with: Win, plus any one of these: ..." */
export interface ScenarioCard {
  heading: string
  /** The team's own result, then the other results that finish it off.
   *  `anyOf: []` means the own result alone does it. */
  blocks: { own: string; anyOf: ScenarioPart[][] }[]
  /** Drawn instead of blocks when no short combination exists. */
  fallback?: string
}

/** One row of tabular content — a claim per line. */
export interface IssueRow {
  /** Where the row sits under the league's rules, for a table that
   *  draws its playoff, bye, promotion and relegation lines. */
  zone?: 'bye' | 'playoff' | 'promotion' | 'relegation'
  /** A heading the row sits under, such as a division. Rows sharing a
   *  group are consecutive; the renderer prints the heading once. */
  group?: string
  /** Left gutter: a rank, a slot, a grade. */
  lead?: string
  label: string
  /** Right-aligned figure. */
  value?: string
  /** Small line under the label — identity. Who, and what position. */
  sub?: string
  /**
   * The row's one interesting sentence, set apart from `sub`.
   *
   * These were concatenated, which put "7 other teams bid, next best
   * $10" at the same size, weight and colour as "WR". The label copy
   * and the story are not the same thing and must not read as one.
   */
  note?: string
  /** What it takes, per goal still open. Present mode and the share
   *  card read `note`; the page draws these. */
  scenarios?: ScenarioCard[]
  teamId?: string
  logoUrl?: string
  logoColor?: string
  logoInitials?: string
  /** A face, when the row is about a person. Vertical format gives a
   *  row its own screen, and a name alone on a screen is thin. */
  imageUrl?: string
  /** A chase, drawn rather than described. "14 from 8,000" is a
   *  number a reader has to do arithmetic on; a bar at 99.8% is the
   *  same fact felt instantly. Only for rows where `value` is a
   *  target being approached. */
  progress?: {
    /** Where they stand. */
    value: number
    /** What they are chasing. */
    target: number
    /** True when this row IS the record rather than chasing one. */
    held?: boolean
    /** The other side of a race, drawn at the SAME weight — a chase
     *  with nobody to compare against is half a story, and a tie
     *  rendered as one full bar plus a footnote does not look tied. */
    against?: {
      name: string
      value: number
      logoUrl?: string
      logoColor?: string
      logoInitials?: string
    }
    /**
     * Who is next up the list, and by how much.
     *
     * NOT the same as `against`. That is the other half of a race this
     * row IS, and gets equal billing. This is the team one rung above
     * on a different ladder — it rides at the END of the track, where
     * the thing being chased belongs, so "851 behind" is a distance a
     * reader sees rather than a clause they parse.
     */
    neighbour?: {
      name: string
      gap: number
      /** True at the top, where the gap is daylight held, not owed. */
      leader?: boolean
      logoUrl?: string
      logoColor?: string
      logoInitials?: string
    }
  }
}

/** One team, presented on its own. */
export interface IssueCard {
  teamId: string
  /** 1 = top. */
  rank: number
  fieldSize: number
  teamName: string
  /** Short verdict word — "Contender", a draft grade. Omitted when the
   *  data cannot support one rather than defaulted to something bland. */
  tier?: string
  statValue: string
  statLabel: string
  /** Movement since a stated earlier point. Omitted, never "+0". */
  movement?: { places: number; label: string }
  chips?: { value: string; label: string }[]
  /** One or two lines of detail. This is where a card earns its place:
   *  the specific, slightly uncomfortable fact about THIS team. */
  notes?: string[]
  logoUrl?: string
  logoColor?: string
  logoInitials?: string
}

/**
 * A section of the issue.
 *
 * Content is exactly one of chips / rows / cards, or none at all for a
 * pure statement. A section carrying two kinds is a section that has
 * not decided what it is.
 */
/**
 * A section's artwork.
 *
 * Sized DOWN from the cover on purpose: the cover earns a half-screen
 * portrait, and a page where every section shouts at that volume is a
 * page with no hierarchy. These are identity marks — they tell you
 * whose story this is at a glance — not illustrations.
 */
export interface IssueVisual {
  /** One team's mark, or two set against each other. */
  teamIds: string[]
  /** Optional player face, for a section about a person. */
  playerHeadshotUrl?: string
  /** Resolved at build time so the renderer stays dumb. */
  logos: {
    teamId: string
    url?: string
    color?: string
    initials?: string
  }[]
}

export interface IssueSection {
  /** Stable id — render keys, deep links, and the present-mode route. */
  id: string
  /** Small label above the headline: "The verdict", "Power rankings". */
  eyebrow: string
  headline: string
  support?: string
  /** Artwork beside the headline. Omitted when a section has no
   *  subject worth picturing — the schedule is about everybody, so it
   *  gets none rather than an arbitrary crest. */
  visual?: IssueVisual
  chips?: { value: string; label: string }[]
  rows?: IssueRow[]
  cards?: IssueCard[]
  /**
   * Order within the issue. Lower runs earlier.
   *
   * Deliberately a number rather than array position: sections are
   * emitted by independent builders that must not need to know about
   * each other to sit in the right place.
   */
  priority: number
  /**
   * Whether this section can be presented ON ITS OWN.
   *
   * Not the same as "appears in the issue deck" — every section does
   * that. This is whether it earns its own button, and the bar is
   * whether there is a SEQUENCE to walk through.
   *
   * A statement is one slide. Presenting it full-screen is a single
   * card somebody reads in two seconds, which is not a presentation
   * and not a clip. A section with cards or rows is ten teams or five
   * claims, revealed one at a time, which is the whole point.
   *
   * So it defaults to whether the section has cards or rows — see
   * `isPresentable`. Explicit `true` or `false` overrides that for the
   * cases the default cannot know about.
   */
  presentable?: boolean
  /**
   * A bespoke deck this section introduces, by deck id.
   *
   * `presentable` asks whether a section can generate its OWN slides
   * from its own rows and cards. This asks a different question: does
   * a purpose-built deck already exist that this section is the
   * doorway to? The draft is one statement on the page and a
   * ten-card countdown in present mode, and the button belongs beside
   * the statement — which is where a reader looks for it — rather than
   * on whichever legacy section happens to be rendering at the foot of
   * the page.
   *
   * Set it and the section gets a button regardless of `presentable`.
   */
  deckId?: string
}

export interface Issue {
  /** Which league, and which week this covers. */
  leagueName: string
  season: number
  /** 0 before kickoff. */
  week: number
  /** What the issue is running on — stated, so it cannot misdescribe
   *  itself the way the board once claimed "preseason" in week six. */
  basis: string
  /** Ordered, priority-sorted. */
  sections: IssueSection[]
}

/**
 * Whether a section earns its own Present button.
 *
 * The default is structural rather than editorial: a section with a
 * sequence to walk through can be presented; a section that is one
 * headline cannot. Every section still appears inside the full-issue
 * deck — this only governs the standalone button.
 */
export function isPresentable(section: IssueSection): boolean {
  if (section.presentable !== undefined) return section.presentable
  return (section.cards?.length ?? 0) > 0 || (section.rows?.length ?? 0) > 0
}

/** Sections in reading order. */
export function orderSections(sections: IssueSection[]): IssueSection[] {
  return [...sections].sort((a, b) => a.priority - b.priority)
}
