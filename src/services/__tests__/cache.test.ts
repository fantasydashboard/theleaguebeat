import { beforeEach, describe, expect, it } from 'vitest'

/**
 * A localStorage with a real quota, counted the way browsers count it
 * (UTF-16: two bytes a character, keys included).
 */
function quotaStorage(limitBytes: number) {
  const store = new Map<string, string>()
  const used = () => [...store].reduce((n, [k, v]) => n + (k.length + v.length) * 2, 0)
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      const prev = store.get(k)
      const next = used() - (prev != null ? (k.length + prev.length) * 2 : 0) + (k.length + v.length) * 2
      if (next > limitBytes) {
        const e = new Error('quota')
        e.name = 'QuotaExceededError'
        throw e
      }
      store.set(k, v)
    },
    removeItem: (k: string) => { store.delete(k) },
    clear: () => store.clear(),
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size },
    used,
  }
}

const KB = 1024
let storage: ReturnType<typeof quotaStorage>

beforeEach(() => {
  storage = quotaStorage(1024 * KB)
  ;(globalThis as any).localStorage = storage
})

/** A payload of roughly `kb` kilobytes once stored. */
const blob = (kb: number) => 'x'.repeat((kb * KB) / 2)

/** Can a small unrelated write (say, a sign-in session) still land? */
function canWriteSession(): boolean {
  try {
    storage.setItem('sb-test-auth-token', blob(8))
    storage.removeItem('sb-test-auth-token')
    return true
  } catch {
    return false
  }
}

describe('cache', () => {
  it('never fills localStorage: other writers always have room', async () => {
    const { cache, CACHE_TTL } = await import('../cache')
    // Ten 150KB entries, none expired: 1.5MB into a 1MB store.
    for (let i = 0; i < 10; i++) cache.set('espn_matchups', blob(150), CACHE_TTL.COMPLETED, `w${i}`)
    // Small entries fill whatever gaps the big ones left.
    for (let i = 0; i < 60; i++) cache.set('sleeper_users', blob(5), CACHE_TTL.COMPLETED, `u${i}`)
    expect(canWriteSession()).toBe(true)
  })

  it('evicts the oldest entries first, and keeps the newest', async () => {
    const { cache, CACHE_TTL } = await import('../cache')
    for (let i = 0; i < 10; i++) cache.set('espn_matchups', blob(150), CACHE_TTL.COMPLETED, `w${i}`)
    const keys = Object.keys(Object.fromEntries([...Array(storage.length)].map((_, i) => [storage.key(i), 1])))
    expect(keys.some((k) => k.endsWith('_w9'))).toBe(true)
    expect(keys.some((k) => k.endsWith('_w0'))).toBe(false)
  })

  it('keeps an oversized entry in memory only', async () => {
    const { cache, CACHE_TTL } = await import('../cache')
    cache.set('espn_matchups', blob(600), CACHE_TTL.COMPLETED, 'huge')
    expect(storage.used()).toBeLessThan(10 * KB)
    // Still served for this page load.
    expect(cache.get('espn_matchups', 'huge')).not.toBeNull()
  })

  it('makes room in a store that is already full', async () => {
    // A browser that filled up under the old cache: nothing expired,
    // nothing writable.
    for (let i = 0; i < 7; i++) {
      storage.setItem(`ufd_cache_v1_espn_matchups_old${i}`, JSON.stringify({ data: blob(140), timestamp: Date.now() - i, ttl: 1e9 }))
    }
    try { storage.setItem('filler', blob(1024)) } catch { /* fill the rest */ }
    let k = 512
    let n = 0
    while (k >= 1) { try { storage.setItem(`f${n++}`, blob(k)) } catch { k = Math.floor(k / 2) } }
    expect(canWriteSession()).toBe(false)

    const { ensureStorageHeadroom } = await import('../cache')
    ensureStorageHeadroom()
    expect(canWriteSession()).toBe(true)
  })
})
