// HiveMuteService.ts
//
// Builds the list of accounts to hide from three kinds of source: the
// HiveSnaps community's muted/moderated members and the viewer's personal
// mute (native follow/ignore) list, both from Hive's own bridge API, plus the
// shared blacklists served by the 3Speak checker.
// Mirrors snapie-io's mutedAccountsManager: union all the sources, cache the result for 24h (in-memory, per-username), and fall back to
// stale cached data instead of an empty set when a fetch fails, so a flaky
// network moment doesn't silently turn filtering off.

import { getClient } from './HiveClient';

// Kept as its own constant rather than importing hooks/useBlogFeed's
// SNAPIE_COMMUNITY — that file pulls in AvatarService (and transitively
// AsyncStorage), which this pure data-fetching service has no other reason
// to depend on. Same string other call sites already hardcode (e.g.
// useCompose.ts's blog-post tags).
const SNAPIE_COMMUNITY = 'hive-178315';

const CACHE_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

/** Shared blacklists, the same ones snapie.io uses. Each responds
 *  `{ names: string[], ... }`. */
export const SHARED_BLACKLIST_URLS = [
  'https://checker.3speak.tv/hive-blacklist', // @hiveio's list, loaded from Hive
  'https://checker.3speak.tv/comment-mutes', // 3Speak's own list
] as const;
const SHARED_BLACKLIST_TIMEOUT_MS = 5000;
// How long a list is kept when a shared blacklist couldn't be refreshed.
const SHARED_BLACKLIST_RETRY_MS = 5 * 60 * 1000;

interface CachedMutedList {
  accounts: string[];
  expiresAt: number;
}

const cache = new Map<string, CachedMutedList>();
// The shared blacklists are the same for every viewer, so they're cached per
// URL and survive a mute/unmute or an account switch.
const sharedCache = new Map<string, { names: string[]; timestamp: number }>();
const inFlight = new Map<string, Promise<Set<string>>>();
// True if the most recent fetchMutedList call for this user hit the catch
// branch below (a bridge call failed). Callers that persist the result into
// a longer-lived outer cache (e.g. the app store's 24h MUTED_LIST cache)
// should use a short retry lifetime instead when this is true, so a
// connectivity blip doesn't block muting for a full day.
const lastFetchFailed = new Map<string, boolean>();
// Bumped by clearMutedListCache. A fetch captures the epoch it started
// with and only writes to `cache` if it's still current — otherwise a
// mute/unmute that lands mid-fetch can't have its own invalidation undone
// by that now-stale fetch resolving afterward.
const epoch = new Map<string, number>();

type CommunityRoleEntry = [account: string, role: string, title?: string];

const COMMUNITY_ROLES_PAGE_SIZE = 1000;

async function fetchCommunityMutedList(): Promise<string[]> {
  const client = getClient();
  const muted: string[] = [];
  let last = '';

  // bridge.list_community_roles only returns one page per call — page
  // through with `last` until a short page tells us we've reached the end,
  // so a community with >1000 role entries doesn't silently lose the rest.
  for (;;) {
    const roles = (await client.call('bridge', 'list_community_roles', {
      community: SNAPIE_COMMUNITY,
      last,
      limit: COMMUNITY_ROLES_PAGE_SIZE,
    })) as CommunityRoleEntry[] | null;
    const page = roles ?? [];

    for (const entry of page) {
      if (entry[1] === 'muted') muted.push(entry[0]);
    }

    if (page.length < COMMUNITY_ROLES_PAGE_SIZE) break;
    last = page[page.length - 1][0];
  }

  return muted;
}

async function fetchPersonalMutedList(username: string): Promise<string[]> {
  const client = getClient();
  const entries = (await client.call('bridge', 'get_follow_list', {
    observer: username,
    follow_type: 'muted',
  })) as { name: string }[] | null;
  return (entries ?? []).map(entry => entry.name);
}

/**
 * One shared blacklist. Never throws: when it can't be loaded, `ok` is false
 * and `names` is the last known list, so a checker outage doesn't take the
 * community and personal mutes down with it.
 */
async function fetchSharedBlacklist(url: string): Promise<{ names: string[]; ok: boolean }> {
  const cached = sharedCache.get(url);
  if (cached && Date.now() - cached.timestamp < CACHE_DURATION_MS) {
    return { names: cached.names, ok: true };
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Raced rather than only aborted, so a body that stalls after the headers
    // arrive can't hold up the whole mute list.
    const names = await Promise.race([
      (async () => {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!Array.isArray(data?.names)) throw new Error('Unexpected response');
        return data.names.filter((n: unknown): n is string => typeof n === 'string') as string[];
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('Timed out'));
          controller.abort();
        }, SHARED_BLACKLIST_TIMEOUT_MS);
      }),
    ]);
    sharedCache.set(url, { names, timestamp: Date.now() });
    return { names, ok: true };
  } catch (err) {
    console.warn(`[HiveMuteService] Shared blacklist ${url} failed:`, err);
    return { names: cached?.names ?? [], ok: false };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Returns the union of community-muted accounts, the shared blacklists and
 * `username`'s personal mutes (Hive native follow/ignore), lowercased. Pass
 * '' for a signed-out viewer, who gets everything but personal mutes. Never
 * throws: a source that fails falls back to the last known result.
 */
export async function fetchMutedList(username: string): Promise<Set<string>> {
  const key = username.toLowerCase();

  const existingFetch = inFlight.get(key);
  if (existingFetch) return existingFetch;

  const cached = cache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    return new Set(cached.accounts);
  }

  const startEpoch = epoch.get(key) ?? 0;

  const fetchPromise = (async (): Promise<Set<string>> => {
    // Never rejects, so the fallback below can use it too.
    const sharedPromise = Promise.all(SHARED_BLACKLIST_URLS.map(fetchSharedBlacklist));
    let result: Set<string>;
    try {
      // Settle independently — one source rejecting shouldn't discard the
      // other's result the way Promise.all would.
      const [communityResult, personalResult] = await Promise.allSettled([
        fetchCommunityMutedList(),
        username ? fetchPersonalMutedList(username) : Promise.resolve([]),
      ]);

      if (communityResult.status === 'rejected' && (!username || personalResult.status === 'rejected')) {
        throw communityResult.reason;
      }
      if (communityResult.status === 'rejected') {
        console.error('[HiveMuteService] Community-muted fetch failed:', communityResult.reason);
      }
      if (personalResult.status === 'rejected') {
        console.error('[HiveMuteService] Personal-muted fetch failed:', personalResult.reason);
      }

      const communityMuted = communityResult.status === 'fulfilled' ? communityResult.value : [];
      const personalMuted = personalResult.status === 'fulfilled' ? personalResult.value : [];

      const shared = await sharedPromise;
      const sharedNames = shared.flatMap(list => list.names);
      const sharedOk = shared.every(list => list.ok);

      const partial = communityResult.status === 'rejected' || personalResult.status === 'rejected';
      // One source missing: keep what we knew before as well, so a failed
      // half can't unhide its mutes, and don't cache the result as fresh
      // (the next call retries both).
      const accounts = Array.from(
        new Set(
          [...communityMuted, ...personalMuted, ...sharedNames, ...(partial ? cached?.accounts ?? [] : [])].map(a =>
            a.toLowerCase()
          )
        )
      );

      if (partial) {
        lastFetchFailed.set(key, true);
        // Remember what did load, already expired: the next call still
        // refetches, but if that fails too, these stay hidden.
        if ((epoch.get(key) ?? 0) === startEpoch) cache.set(key, { accounts, expiresAt: 0 });
      } else if ((epoch.get(key) ?? 0) === startEpoch) {
        // Missing a shared blacklist isn't a failure (the list is good enough
        // to show posts against), but don't settle for it for a whole day.
        cache.set(key, {
          accounts,
          expiresAt: Date.now() + (sharedOk ? CACHE_DURATION_MS : SHARED_BLACKLIST_RETRY_MS),
        });
        lastFetchFailed.delete(key);
      }
      result = new Set(accounts);
    } catch (err) {
      console.error('[HiveMuteService] Error fetching muted list, falling back to cache:', err);
      lastFetchFailed.set(key, true);
      // Fail closed: prefer stale cached data over an empty set, so a
      // flaky/offline moment doesn't silently disable muting.
      const sharedNames = (await sharedPromise).flatMap(list => list.names.map(a => a.toLowerCase()));
      result = new Set([...(cached?.accounts ?? []), ...sharedNames]);
    }
    // A mute/unmute landed meanwhile: this result predates it, and
    // clearMutedListCache already dropped our inFlight entry, so this joins
    // (or starts) the fetch that includes the change.
    if ((epoch.get(key) ?? 0) !== startEpoch) return fetchMutedList(username);
    inFlight.delete(key);
    return result;
  })();

  inFlight.set(key, fetchPromise);
  return fetchPromise;
}

/** True if the most recent fetchMutedList call for `username` failed, or
 *  half failed, and fell back to stale/empty data. See `lastFetchFailed`. */
export function didLastMutedListFetchFail(username: string): boolean {
  return lastFetchFailed.get(username.toLowerCase()) ?? false;
}

/** When `username`'s cached muted list goes stale (and the next
 *  fetchMutedList refetches), 0 if it already is, or null if nothing is cached. */
export function mutedListExpiresAt(username: string): number | null {
  const cached = cache.get(username.toLowerCase());
  return cached ? cached.expiresAt : null;
}

/** Marks a user's cached muted list as stale, forcing the next
 *  fetchMutedList call to hit the network. The old list is kept as the
 *  fallback in case that fetch fails. Call after a mute/unmute. */
export function clearMutedListCache(username: string): void {
  const key = username.toLowerCase();
  const cached = cache.get(key);
  if (cached) cache.set(key, { ...cached, expiresAt: 0 });
  // Bump the epoch so a fetch already in flight (started before this
  // mute/unmute) can't repopulate the cache with pre-change data once it
  // resolves. Also drop the in-flight entry itself so the next caller
  // starts a fresh fetch instead of awaiting that stale one.
  epoch.set(key, (epoch.get(key) ?? 0) + 1);
  inFlight.delete(key);
}
