/**
 * Local caching service for API data
 * Stores data in localStorage with TTL (time-to-live) support
 * Historical/completed data is cached longer than live data
 */

interface CacheEntry<T> {
  data: T
  timestamp: number
  ttl: number // milliseconds
}

// Cache durations
export const CACHE_TTL = {
  // Historical data that never changes
  PERMANENT: 7 * 24 * 60 * 60 * 1000, // 7 days
  
  // Completed season/week data
  COMPLETED: 24 * 60 * 60 * 1000, // 24 hours
  
  // Current week data (might update during games)
  CURRENT: 5 * 60 * 1000, // 5 minutes
  
  // League metadata
  METADATA: 60 * 60 * 1000, // 1 hour
  
  // Standings and teams
  STANDINGS: 15 * 60 * 1000, // 15 minutes
  
  // Settings that rarely change
  SETTINGS: 24 * 60 * 60 * 1000, // 24 hours
}

const CACHE_PREFIX = 'ufd_cache_'
const CACHE_VERSION = 'v1_'

class CacheService {
  private memoryCache: Map<string, CacheEntry<any>> = new Map()
  
  /**
   * Generate a cache key
   */
  private getKey(namespace: string, ...parts: (string | number)[]): string {
    return `${CACHE_PREFIX}${CACHE_VERSION}${namespace}_${parts.join('_')}`
  }
  
  /**
   * Get data from cache (memory first, then localStorage)
   */
  get<T>(namespace: string, ...keyParts: (string | number)[]): T | null {
    const key = this.getKey(namespace, ...keyParts)
    
    // Check memory cache first
    const memEntry = this.memoryCache.get(key)
    if (memEntry && !this.isExpired(memEntry)) {
      return memEntry.data as T
    }
    
    // Check localStorage
    try {
      const stored = localStorage.getItem(key)
      if (stored) {
        const entry: CacheEntry<T> = JSON.parse(stored)
        if (!this.isExpired(entry)) {
          // Restore to memory cache
          this.memoryCache.set(key, entry)
          return entry.data
        } else {
          // Clean up expired entry
          localStorage.removeItem(key)
        }
      }
    } catch (e) {
      console.warn('Cache read error:', e)
    }
    
    return null
  }
  
  /**
   * Store data in cache
   */
  set<T>(namespace: string, data: T, ttl: number, ...keyParts: (string | number)[]): void {
    const key = this.getKey(namespace, ...keyParts)
    const entry: CacheEntry<T> = {
      data,
      timestamp: Date.now(),
      ttl
    }

    // Store in memory
    this.memoryCache.set(key, entry)

    // Store in localStorage, but never at the cost of everything else
    // the page keeps there. This cache used to write until the store was
    // full (one ESPN week is ~2MB), and a full store breaks the sign-in:
    // Supabase checks it can write to localStorage when the page loads,
    // and when it cannot, it falls back to memory and never reads the
    // saved session. So: oversized entries stay in memory, the cache
    // keeps to a budget, and every write leaves headroom behind it.
    let json: string
    try {
      json = JSON.stringify(entry)
    } catch {
      return
    }
    const bytes = (key.length + json.length) * 2
    if (bytes > MAX_ENTRY_BYTES) {
      safeRemove(key)
      return
    }
    try {
      trimToBudget(PERSIST_BUDGET_BYTES - bytes, key)
      writeEvicting(key, json)
      ensureStorageHeadroom()
    } catch (e) {
      console.warn('Cache write skipped:', e)
    }
  }

  /**
   * Check if cache entry is expired
   */
  private isExpired(entry: CacheEntry<any>): boolean {
    return Date.now() - entry.timestamp > entry.ttl
  }
  
  /**
   * Clear specific cache entry
   */
  clear(namespace: string, ...keyParts: (string | number)[]): void {
    const key = this.getKey(namespace, ...keyParts)
    this.memoryCache.delete(key)
    localStorage.removeItem(key)
  }
  
  /**
   * Clear all cache entries for a namespace
   */
  clearNamespace(namespace: string): void {
    const prefix = `${CACHE_PREFIX}${CACHE_VERSION}${namespace}_`
    
    // Clear memory cache
    for (const key of this.memoryCache.keys()) {
      if (key.startsWith(prefix)) {
        this.memoryCache.delete(key)
      }
    }
    
    // Clear localStorage
    const keysToRemove: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(prefix)) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach(key => localStorage.removeItem(key))
  }
  
  /**
   * Clear all UFD cache entries
   */
  clearAll(): void {
    this.memoryCache.clear()
    
    const keysToRemove: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(CACHE_PREFIX)) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach(key => localStorage.removeItem(key))
    
    console.log(`Cleared ${keysToRemove.length} cache entries`)
  }
  
  /**
   * Clean up expired entries
   */
  cleanup(): void {
    const keysToRemove: string[] = []
    
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(CACHE_PREFIX)) {
        try {
          const stored = localStorage.getItem(key)
          if (stored) {
            const entry = JSON.parse(stored)
            if (this.isExpired(entry)) {
              keysToRemove.push(key)
            }
          }
        } catch {
          keysToRemove.push(key!)
        }
      }
    }
    
    keysToRemove.forEach(key => {
      localStorage.removeItem(key)
      this.memoryCache.delete(key)
    })
    
    if (keysToRemove.length > 0) {
      console.log(`Cache cleanup: removed ${keysToRemove.length} expired entries`)
    }
  }
  
  /**
   * Get cache statistics
   */
  getStats(): { memoryEntries: number; localStorageEntries: number; totalSize: string } {
    let localStorageEntries = 0
    let totalSize = 0
    
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(CACHE_PREFIX)) {
        localStorageEntries++
        const item = localStorage.getItem(key)
        if (item) {
          totalSize += item.length * 2 // UTF-16 encoding
        }
      }
    }
    
    return {
      memoryEntries: this.memoryCache.size,
      localStorageEntries,
      totalSize: `${(totalSize / 1024).toFixed(1)} KB`
    }
  }
}

// Export singleton instance
/* ─────────────────────────────────────────────────────────────────
   Storage budget. localStorage is shared with the Supabase session,
   and browsers cap it at roughly 5MB (Safari) to 10MB (Chrome). The
   cache is a convenience; the session is not.
───────────────────────────────────────────────────────────────── */

/** The most the cache may hold in localStorage, in bytes (UTF-16). */
const PERSIST_BUDGET_BYTES = 2 * 1024 * 1024
/** Anything larger is kept in memory for the page load only. */
const MAX_ENTRY_BYTES = 256 * 1024
/** Free space every write must leave behind for other writers. */
const HEADROOM_BYTES = 64 * 1024

interface StoredMeta { key: string; bytes: number; expired: boolean; timestamp: number }

function safeRemove(key: string): void {
  try { localStorage.removeItem(key) } catch { /* nothing to do */ }
}

/** Our entries, oldest and expired first: the eviction order. */
function cacheEntries(exceptKey?: string): StoredMeta[] {
  const out: StoredMeta[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key || !key.startsWith(CACHE_PREFIX) || key === exceptKey) continue
    const raw = localStorage.getItem(key) ?? ''
    let timestamp = 0
    let expired = true
    try {
      const e = JSON.parse(raw) as CacheEntry<unknown>
      timestamp = e.timestamp ?? 0
      expired = Date.now() - timestamp > (e.ttl ?? 0)
    } catch { /* unreadable: evict first */ }
    out.push({ key, bytes: (key.length + raw.length) * 2, expired, timestamp })
  }
  return out.sort((a, b) => Number(b.expired) - Number(a.expired) || a.timestamp - b.timestamp)
}

/** Evict until the cache's own entries fit in `budget` bytes. */
function trimToBudget(budget: number, exceptKey?: string): void {
  const entries = cacheEntries(exceptKey)
  let total = entries.reduce((n, e) => n + e.bytes, 0)
  for (const e of entries) {
    if (total <= budget && !e.expired) break
    safeRemove(e.key)
    total -= e.bytes
  }
}

/** Write, evicting the oldest entries while the browser says it is full. */
function writeEvicting(key: string, json: string): void {
  const queue = cacheEntries(key)
  for (;;) {
    try {
      localStorage.setItem(key, json)
      return
    } catch (e) {
      const next = queue.shift()
      if (!next) throw e
      safeRemove(next.key)
    }
  }
}

function hasHeadroom(): boolean {
  const probe = '__tlb_headroom__'
  try {
    localStorage.setItem(probe, 'x'.repeat(HEADROOM_BYTES / 2))
    localStorage.removeItem(probe)
    return true
  } catch {
    safeRemove(probe)
    return false
  }
}

/**
 * Make sure localStorage has room for writers other than this cache,
 * evicting cache entries (expired first, then oldest) until it does.
 *
 * Runs before the Supabase client is created (see lib/supabase.ts), so
 * a browser filled up by the old unbounded cache is repaired on the
 * very next load instead of staying signed out.
 */
export function ensureStorageHeadroom(): void {
  try {
    if (typeof localStorage === 'undefined') return
    trimToBudget(PERSIST_BUDGET_BYTES)
    if (hasHeadroom()) return
    for (const e of cacheEntries()) {
      safeRemove(e.key)
      if (hasHeadroom()) return
    }
  } catch {
    /* storage unavailable: nothing to repair */
  }
}

export const cache = new CacheService()

// Cache key namespaces
export const CACHE_KEYS = {
  YAHOO_METADATA: 'yahoo_meta',
  YAHOO_STANDINGS: 'yahoo_standings',
  YAHOO_TEAMS: 'yahoo_teams',
  YAHOO_MATCHUPS: 'yahoo_matchups',
  YAHOO_SETTINGS: 'yahoo_settings',
  YAHOO_TRANSACTIONS: 'yahoo_transactions',
  YAHOO_CATEGORY_MATCHUPS: 'yahoo_cat_matchups_v2',
  SLEEPER_MATCHUPS: 'sleeper_matchups',
  SLEEPER_ROSTERS: 'sleeper_rosters',
}
