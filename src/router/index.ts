import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useLeaguesStore } from '@/stores/leaguesNew'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(_to, _from, savedPosition) {
    if (savedPosition) return savedPosition
    return { top: 0, behavior: 'instant' }
  },
  routes: [
    // Landing page — public marketing surface. Signed-in users with
    // saved leagues short-circuit to their primary league via the
    // LandingView's onMounted (and via this route's beforeEnter as a
    // belt-and-suspenders fallback when the stores are pre-hydrated).
    {
      path: '/',
      name: 'landing',
      component: () => import('@/views/LandingView.vue'),
      beforeEnter: (to, _from, next) => {
        const authStore = useAuthStore()
        const leaguesStore = useLeaguesStore()
        // A reader sent here on the way somewhere goes back there.
        const redirect = to.query.redirect
        if (
          authStore.isAuthenticated &&
          typeof redirect === 'string' &&
          redirect.startsWith('/') &&
          !redirect.startsWith('//')
        ) {
          next(redirect)
          return
        }
        if (authStore.isAuthenticated && leaguesStore.leagues.length > 0) {
          const primary = leaguesStore.leagues.find((l) => l.is_primary)
          const target = primary ?? leaguesStore.leagues[0]
          next(`/leagues/${target.id}/the-issue`)
          return
        }
        next()
      },
    },

    // Auth flow
    {
      path: '/auth/callback',
      name: 'auth-callback',
      component: () => import('@/views/AuthCallbackView.vue'),
    },
    {
      path: '/auth/yahoo-callback',
      name: 'yahoo-callback',
      component: () => import('@/views/YahooCallbackView.vue'),
    },
    {
      path: '/auth/yahoo-error',
      name: 'yahoo-error',
      component: () => import('@/views/YahooErrorView.vue'),
    },

    // Privacy (public)
    {
      path: '/privacy',
      name: 'privacy',
      component: () => import('@/views/PrivacyView.vue'),
      meta: { public: true },
    },

    // Public share route — anonymous, read-only issue view. The
    // `shareSlug` is the league's Supabase `leagues.id` UUID. Used as
    // the URL someone forwards to their league chat. No auth required.
    {
      path: '/i/:shareSlug',
      name: 'public-share',
      component: () => import('@/views/PublicShareView.vue'),
      meta: { public: true },
    },

    // Settings (authenticated — manage connected leagues)
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/SettingsView.vue'),
      meta: { requiresAuth: true },
    },

    // Signup landing
    {
      path: '/signup',
      name: 'signup-page',
      component: () => import('@/views/SignupPage.vue'),
    },

    // Internal brand exploration — wordmark mockups for the logo.
    // Hidden from production via the hostname guard below.
    {
      path: '/internal/logo-mockups',
      name: 'internal-logo-mockups',
      component: () => import('@/views/LogoMockupsView.vue'),
    },
    {
      // The share card renders off-screen during a real capture, so it
      // is the one part of the Issue nobody can look at while building
      // it — and a card that lays out wrong still exports, silently.
      path: '/internal/share-preview',
      name: 'internal-share-preview',
      component: () => import('@/views/ShareCardPreviewView.vue'),
    },

    // Live league routes — your real connected leagues. URL is keyed
    // by the Supabase `leagues.id` UUID so the switcher can deep-link
    // without exposing platform identifiers.
    {
      // PRESENT MODE IS TOP-LEVEL, not a child of the league layout.
      // Nested, the app's masthead and nav tabs rendered on top of what
      // is meant to be a full-screen presentation — the audience saw
      // "YOUR COLUMN / THE ISSUE" above the slide, and the deck's own
      // chrome (exit, format toggle) was pushed behind it and became
      // unreachable.
      //
      // One deck per URL so a specific one can be linked and reopened.
      path: '/leagues/:leagueId/present/:deckId',
      name: 'my-league-present',
      component: () => import('@/views/PresentView.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/leagues/:leagueId',
      component: () => import('@/views/MyLeagueLayout.vue'),
      meta: { requiresAuth: true },
      children: [
        { path: '', redirect: (to) => `/leagues/${to.params.leagueId}/the-issue` },
        {
          path: 'your-column',
          name: 'my-league-your-column',
          component: () => import('@/views/YourColumnView.vue'),
        },
        {
          // The Beat is retired. It rendered the same week the Issue
          // renders, at a different temperature, and it never supported
          // points leagues at all — a football league got an
          // "unsupported format" panel and nothing else. Redirect
          // rather than 404: this path was the league default for
          // months and is in bookmarks and history.
          path: 'the-beat',
          redirect: (to) => `/leagues/${to.params.leagueId}/the-issue`,
        },
        {
          // New single-page Issue view — magazine spread. Lives
          // alongside the existing power-rankings/matchups/draft
          // pages during the transition; once the feature work
          // lands here, those legacy pages get demoted.
          path: 'the-issue',
          name: 'my-league-the-issue',
          component: () => import('@/views/IssueView.vue'),
        },
        {
          // Specific issue by week number. V0 renders current data
          // for any week — past-issue persistence is a V1 task —
          // but the route structure ships now so prev/next nav and
          // sharing past issues works architecturally.
          path: 'the-issue/:weekNumber(\\d+)',
          name: 'my-league-the-issue-week',
          component: () => import('@/views/IssueView.vue'),
        },
        {
          // Legacy /home path — orphaned now that THE BEAT is the
          // daily home. Redirect rather than render so old bookmarks
          // and deep links land on the current surface. The original
          // CategoryDemoHomeView remains in the codebase for
          // reference but is no longer reachable via the nav.
          path: 'home',
          redirect: (to) => `/leagues/${to.params.leagueId}/the-issue`,
        },
        {
          path: 'power-rankings',
          name: 'my-league-power-rankings',
          component: () => import('@/views/CategoryDemoPowerRankingsView.vue'),
        },
        {
          path: 'matchups',
          name: 'my-league-matchups',
          component: () => import('@/views/CategoryDemoMatchupsView.vue'),
        },
        {
          path: 'draft',
          name: 'my-league-draft',
          component: () => import('@/views/CategoryDemoDraftView.vue'),
        },
        {
          // Chronicles — the editorial archive. Year-Cards + The
          // Eras + The Receipts. Previously this route hosted a
          // separate "landing" hub page that just linked to two
          // sub-pages, but the three-tab structure (Chronicles /
          // Seasons / Records) created a circular UX where the
          // CHRONICLES sub-tab was a hub for its siblings. Now
          // Chronicles IS the editorial archive directly.
          // Chronicles is retired. Past issues are reached through the
          // Issue's own prev/next navigation, and the Hall of Fame
          // belongs on the dashboard rather than in a weekly
          // publication.
          path: 'chronicles',
          redirect: (to) => `/leagues/${to.params.leagueId}/the-issue`,
        },
        {
          // Backward-compatible alias for the old /history URL.
          // External shares and old issue cross-links still resolve.
          path: 'history',
          redirect: (to) => `/leagues/${to.params.leagueId}/the-issue`,
        },
        {
          path: 'archive',
          name: 'my-league-archive',
          component: () => import('@/views/CategoryDemoArchiveView.vue'),
        },
      ],
    },

    // Category-league demo (fixture data — for unauthenticated visitors
    // exploring the product before connecting a league).
    {
      path: '/demo-categories',
      component: () => import('@/views/CategoryDemoLayout.vue'),
      children: [
        // First-time visitors land on the connect picker.
        { path: '', redirect: '/demo-categories/connect' },
        {
          path: 'connect',
          name: 'demo-cat-connect',
          component: () => import('@/views/CategoryDemoConnectView.vue'),
        },
        {
          path: 'home',
          name: 'demo-cat-home',
          component: () => import('@/views/CategoryDemoHomeView.vue'),
        },
        {
          path: 'power-rankings',
          name: 'demo-cat-power-rankings',
          component: () => import('@/views/CategoryDemoPowerRankingsView.vue'),
        },
        {
          path: 'matchups',
          name: 'demo-cat-matchups',
          component: () => import('@/views/CategoryDemoMatchupsView.vue'),
        },
        {
          path: 'draft',
          name: 'demo-cat-draft',
          component: () => import('@/views/CategoryDemoDraftView.vue'),
        },
        {
          path: 'history',
          name: 'demo-cat-history',
          component: () => import('@/views/CategoryDemoHistoryView.vue'),
        },
        {
          path: 'archive',
          name: 'demo-cat-archive',
          component: () => import('@/views/CategoryDemoArchiveView.vue'),
        },
      ],
    },

    // Catch-all: anything we don't recognize redirects to the demo.
    {
      path: '/:pathMatch(.*)*',
      redirect: '/demo-categories/connect',
    },
  ],
})

// Navigation guards
router.beforeEach(async (to, _from, next) => {
  // Hide internal brand-exploration surfaces from production.
  if (to.path.startsWith('/internal') && typeof window !== 'undefined') {
    const host = window.location.hostname
    const isProdHost =
      host === 'theleaguebeat.com' || host === 'www.theleaguebeat.com'
    if (isProdHost) {
      next({ path: '/' })
      return
    }
  }

  if (to.meta.requiresAuth) {
    const authStore = useAuthStore()
    // On a cold load the guard runs before the stored session is read,
    // so wait for it rather than bouncing a signed-in reader home.
    if (!authStore.isAuthenticated) await authStore.whenSettled()
    if (!authStore.isAuthenticated) {
      next({ path: '/', query: { redirect: to.fullPath, showLogin: 'true' } })
      return
    }
  }
  next()
})

router.afterEach(() => {
  if (typeof window !== 'undefined' && (window as any).fbq) {
    (window as any).fbq('track', 'PageView')
  }
})

export default router
