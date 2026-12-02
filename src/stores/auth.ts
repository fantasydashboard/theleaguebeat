/**
 * Authentication Store
 * 
 * Handles user authentication state using Supabase Auth.
 * Supports email/password, Google, and Discord login.
 */

import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { handleAuthStateChange } from '@/stores/authStateChange'
import type { User, Session } from '@supabase/supabase-js'
import type { Profile } from '@/types/supabase'

/**
 * Safely extract a human-readable message from any thrown value.
 * Handles AuthError, Error, plain strings, and mystery objects like {}.
 */
function extractErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback
  if (typeof err === 'string' && err.trim()) return err
  if (typeof err === 'object') {
    const e = err as Record<string, unknown>
    // Supabase AuthError shape.
    //
    // auth-js builds this message as
    //   err.msg || err.message || err.error_description || err.error || JSON.stringify(err)
    // (auth-js/lib/fetch.js), so a non-JSON error body — notably the Vercel
    // gateway's plain-text "upstream request timeout" on a 504 — collapses
    // to the literal string "{}" and used to be rendered to the user as-is.
    // Treat that as no message at all so a real explanation surfaces.
    if (typeof e.message === 'string' && e.message.trim() && e.message.trim() !== '{}')
      return e.message
    // Some Supabase errors nest under .error_description (OAuth)
    if (typeof e.error_description === 'string' && (e.error_description as string).trim())
      return e.error_description as string
    // Proxy returned a JSON body with an error field
    if (typeof e.error === 'string' && (e.error as string).trim())
      return e.error as string
    // A 5xx from the gateway carries no usable body, so say something the
    // reader can act on instead of a generic failure.
    if (typeof e.status === 'number' && e.status >= 500)
      return 'The server took too long to respond. Please try again.'
    // Last resort: try JSON stringifying — at least shows something useful in dev
    try {
      const s = JSON.stringify(err)
      if (s && s !== '{}') return `Auth error: ${s}`
    } catch {}
  }
  return fallback
}

export const useAuthStore = defineStore('auth', () => {
  // State
  const user = ref<User | null>(null)
  const profile = ref<Profile | null>(null)
  const session = ref<Session | null>(null)
  const loading = ref(true)
  const initialized = ref(false)  // flips true once, never goes back
  const error = ref<string | null>(null)

  // Resolves once initialize() has finished reading the stored session.
  // The router waits on it: deciding "signed out" before the session is
  // read bounced every deep link to the home page, and a stale session
  // that needs a network refresh made that a certainty.
  let markReady: () => void = () => {}
  const ready = new Promise<void>((resolve) => { markReady = resolve })

  /** Wait for the session to be read, then, if a stored session exists
   *  but has not produced a user yet (it is being refreshed), give the
   *  refresh a few seconds to land. Never waits longer than `maxMs`. */
  async function whenSettled(maxMs = 6000): Promise<void> {
    const deadline = Date.now() + maxMs
    await Promise.race([ready, new Promise((r) => setTimeout(r, maxMs))])
    if (user.value || !hasStoredSession()) return
    while (!user.value && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 100))
    }
  }

  function hasStoredSession(): boolean {
    try {
      return Object.keys(window.localStorage).some((k) => /^sb-.*-auth-token$/.test(k))
    } catch {
      return false
    }
  }

  // Computed
  const isAuthenticated = computed(() => !!user.value)
  const isConfigured = computed(() => isSupabaseConfigured())
  const subscriptionTier = computed(() => profile.value?.subscription_tier || 'free')
  const isPro = computed(() => ['pro', 'premium'].includes(subscriptionTier.value))
  const isPremium = computed(() => subscriptionTier.value === 'premium')

  // Initialize auth state
  async function initialize() {
    console.log('[Auth] Starting initialization...')
    
    if (!supabase) {
      console.error('[Auth] Supabase client is NULL - check env variables')
      loading.value = false
      return
    }

    console.log('[Auth] Supabase client exists, getting session...')

    // Set initialized immediately so the app never hangs on the spinner
    initialized.value = true

    try {
      // Try getSession with a short timeout — it reads localStorage so should be instant
      let currentSession = null

      try {
        const sessionPromise = supabase.auth.getSession()
        const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000))
        const result = await Promise.race([sessionPromise, timeout]) as any
        if (result && result.data) {
          currentSession = result.data.session
        }
      } catch (err) {
        console.error('[Auth] getSession failed:', err)
      }
      
      console.log('[Auth] Session result:', currentSession ? `User: ${currentSession.user?.email}` : 'No session')
      
      if (currentSession) {
        session.value = currentSession
        user.value = currentSession.user
        console.log('[Auth] User set, isAuthenticated should be:', !!user.value)
        
        // Started, not awaited. The profile is decoration; the session is
        // what makes the app usable. Awaiting it here held `loading` true
        // for as long as the profile request took — 20-40s through the
        // Supabase proxy on a cold start — so the whole app looked hung on
        // boot for an already-authenticated user.
        void fetchProfile()
          .then(() => console.log('[Auth] Profile fetched'))
          .catch((profileErr) => {
            console.error('[Auth] Profile fetch failed (non-fatal):', profileErr)
            // Never rethrown — a user is authenticated with or without it.
          })
      }

      // Listen for auth changes.
      //
      // This callback is deliberately NOT async. auth-js awaits every
      // subscriber before signInWithPassword resolves, so anything awaited
      // here sits on the critical path of signing in — an earlier version
      // awaited fetchProfile() and a slow profile request held the sign-in
      // spinner open for 20-40s. See src/stores/authStateChange.ts.
      supabase.auth.onAuthStateChange((event, newSession) => {
        console.log('[Auth] State changed:', event, newSession?.user?.email || 'no user')
        handleAuthStateChange(
          { session: newSession, user: newSession?.user ?? null },
          {
            setSession: (s) => { session.value = s },
            setUser: (u) => { user.value = u },
            clearProfile: () => { profile.value = null },
            loadProfile: fetchProfile,
            onProfileError: (err) => {
              console.error('[Auth] Profile fetch on state change failed:', err)
            },
          },
        )
      })
      
      console.log('[Auth] Initialization complete. isAuthenticated:', !!user.value)
    } catch (err) {
      console.error('[Auth] Initialization error:', err)
      error.value = 'Failed to initialize authentication'
    } finally {
      loading.value = false
      markReady()
      console.log('[Auth] Loading set to false')
    }
  }

  // Fetch user profile
  async function fetchProfile() {
    if (!supabase || !user.value) return

    try {
      const { data, error: fetchError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.value.id)
        .single()

      if (fetchError) {
        // Profile might not exist yet, create it
        if (fetchError.code === 'PGRST116') {
          await createProfile()
          return
        }
        throw fetchError
      }

      profile.value = data

      /*
       * Tag a brand-new OAuth account with the product that created it.
       *
       * signUp() carries `product` in its metadata, but signInWithOAuth cannot — the provider
       * owns that payload — so a Google signup would arrive untagged and stay NULL forever.
       *
       * Strictly bounded to accounts created in the last few minutes, and only ever fills a
       * NULL. Stamping any untagged profile on sight would be worse than leaving it blank:
       * Ultimate Fantasy Dashboard shares this table, so a user of theirs opening this app would be
       * relabelled as ours and quietly corrupt both products' numbers.
       */
      /* Read through a local shape: the generated Database type resolves this table to
         `never`, a pre-existing defect, and inheriting it here would add type noise without
         adding safety. */
      const row = data as unknown as { product?: string | null; created_at?: string } | null
      if (row && !row.product && row.created_at) {
        const ageMs = Date.now() - new Date(row.created_at).getTime()
        if (ageMs >= 0 && ageMs < 5 * 60 * 1000) {
          const { error: tagErr } = await supabase
            .from('profiles')
            .update({ product: 'tlb' } as never)
            .eq('id', user.value.id)
            .is('product', null)
          if (!tagErr) profile.value = { ...(data as object), product: 'tlb' } as typeof profile.value
        }
      }
    } catch (err) {
      console.error('Error fetching profile:', err)
    }
  }

  // Create initial profile
  async function createProfile() {
    if (!supabase || !user.value) return

    try {
      const newProfile = {
        id: user.value.id,
        email: user.value.email!,
        full_name: user.value.user_metadata?.full_name || null,
        avatar_url: user.value.user_metadata?.avatar_url || null,
        /*
         * Only when this account is genuinely new.
         *
         * This is the fallback for a MISSING profile row, not for a new signup — the trigger
         * normally creates it. So it also fires when an established user's row has gone
         * astray, and an unconditional tag there would relabel a Ultimate Fantasy Dashboard
         * user as ours the first time they opened this app. Same five-minute bound as the
         * OAuth hook, for the same reason: absent is not ours.
         */
        product: (Date.now() - new Date(user.value.created_at ?? 0).getTime()) < 5 * 60 * 1000
          ? 'tlb'
          : null,
        subscription_tier: 'free' as const
      }

      const { data, error: insertError } = await supabase
        .from('profiles')
        .insert(newProfile)
        .select()
        .single()

      if (insertError) throw insertError
      profile.value = data
    } catch (err) {
      console.error('Error creating profile:', err)
    }
  }

  // Sign up with email/password
  async function signUp(email: string, password: string, fullName?: string) {
    if (!supabase) {
      error.value = 'Authentication not configured'
      return { success: false, error: error.value }
    }

    try {
      error.value = null
      loading.value = true

      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName,
            /*
             * Which product this account came from.
             *
             * The League Beat and its sibling share one Supabase project, one profiles
             * table and one auth schema, and until now nothing recorded which site created
             * an account. That made every signup and conversion number a blend of two
             * businesses, and — worse — let one product consume the other's trial, because
             * both read the same profiles.trial_expires_at while disagreeing about whether
             * it grants access.
             *
             * handle_new_user() copies this onto profiles.product. Accounts created before
             * this shipped stay NULL: unknown, which is the truth, rather than assumed ours.
             */
            product: 'tlb'
          }
        }
      })

      if (signUpError) throw signUpError

      // Meta Pixel - Account Created
      if (typeof window !== 'undefined' && (window as any).fbq) {
        (window as any).fbq('track', 'CompleteRegistration')
      }

      return { success: true, data }
    } catch (err: any) {
      error.value = extractErrorMessage(err, 'Sign up failed')
      return { success: false, error: error.value }
    } finally {
      loading.value = false
    }
  }

  // Sign in with email/password
  async function signIn(email: string, password: string) {
    if (!supabase) {
      error.value = 'Authentication not configured'
      return { success: false, error: error.value }
    }

    try {
      error.value = null
      loading.value = true

      console.log('[Auth] signIn attempt, supabase URL:', import.meta.env.VITE_SUPABASE_URL)
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email, password })
      console.log('[Auth] signIn result:', { data: !!data, error: signInError })

      if (signInError) throw signInError

      return { success: true, data }
    } catch (err: any) {
      error.value = extractErrorMessage(err, 'Sign in failed')
      return { success: false, error: error.value }
    } finally {
      loading.value = false
    }
  }

  // Sign in with OAuth (Google, Discord)
  async function signInWithOAuth(provider: 'google' | 'discord') {
    if (!supabase) {
      error.value = 'Authentication not configured'
      return { success: false, error: error.value }
    }

    try {
      error.value = null

      const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`
        }
      })

      if (oauthError) throw oauthError

      return { success: true, data }
    } catch (err: any) {
      error.value = extractErrorMessage(err, 'OAuth sign in failed')
      return { success: false, error: error.value }
    }
  }

  // Sign out
  async function signOut() {
    if (!supabase) return

    try {
      loading.value = true
      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) throw signOutError

      user.value = null
      profile.value = null
      session.value = null
    } catch (err: any) {
      error.value = extractErrorMessage(err, 'Sign out failed')
    } finally {
      loading.value = false
    }
  }

  // Reset password
  async function resetPassword(email: string) {
    if (!supabase) {
      error.value = 'Authentication not configured'
      return { success: false, error: error.value }
    }

    try {
      error.value = null

      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/reset-password`
      })

      if (resetError) throw resetError

      return { success: true }
    } catch (err: any) {
      error.value = extractErrorMessage(err, 'Password reset failed')
      return { success: false, error: error.value }
    }
  }

  // Update profile
  async function updateProfile(updates: Partial<Profile>) {
    if (!supabase || !user.value) return { success: false, error: 'Not authenticated' }

    try {
      const { data, error: updateError } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user.value.id)
        .select()
        .single()

      if (updateError) throw updateError

      profile.value = data
      return { success: true, data }
    } catch (err: any) {
      return { success: false, error: extractErrorMessage(err, 'Profile update failed') }
    }
  }

  // Link Sleeper account
  async function linkSleeperAccount(sleeperUserId: string) {
    return updateProfile({ sleeper_user_id: sleeperUserId })
  }

  return {
    // State
    user,
    profile,
    session,
    loading,
    initialized,
    error,
    
    // Computed
    isAuthenticated,
    isConfigured,
    subscriptionTier,
    isPro,
    isPremium,
    
    // Actions
    initialize,
    whenSettled,
    signUp,
    signIn,
    signInWithOAuth,
    signOut,
    resetPassword,
    updateProfile,
    linkSleeperAccount
  }
})
