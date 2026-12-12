import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useContentFilter } from '@snapie/content-filter/react';
import { useBlogFeed, type BlogFeedSort, type BlogPost } from './useBlogFeed';
import { contentFilterStore } from '../services/contentFilter';
import { didLastMutedListFetchFail, fetchMutedList, mutedListExpiresAt } from '../services/HiveMuteService';

/** After a failed mute fetch, try again this soon. */
const MUTE_RETRY_MS = 5 * 60 * 1000;

export interface UseCommunityFeedResult {
  /** Posts that pass the viewer's mutes and content filters. */
  posts: BlogPost[];
  /** Posts were fetched but every one of them is hidden. */
  allHidden: boolean;
  /** Spinner state: true until the first page and the mute list are in. */
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  /** The mute list couldn't be loaded, so posts stay hidden; `retry` reloads it. */
  muteError: string | null;
  loadMoreError: string | null;
  refreshing: boolean;
  retry: () => Promise<void>;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
}

/**
 * A community's posts for one sort, hiding muted authors and content
 * filters like the home feed. The mute list comes from HiveMuteService
 * (cached, refetched once stale) and posts stay hidden until a trusted
 * list has loaded, so a muted author can't flash in.
 */
export function useCommunityFeed(tag: string, sort: BlogFeedSort, username: string | null): UseCommunityFeedResult {
  const feed = useBlogFeed({ tag, sort });
  const { fetchPosts, refresh: refreshFeed } = feed;
  const { filter: isFilteredOut } = useContentFilter(contentFilterStore);
  const [muted, setMuted] = useState<ReadonlySet<string> | null>(null);
  const [fetchedOnce, setFetchedOnce] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [muteError, setMuteError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const mutedRef = useRef<ReadonlySet<string> | null>(null);
  // The account `muted` belongs to, the latest mute request, and the timer
  // that rechecks the list when its cache goes stale.
  const mutedForRef = useRef<string | null | undefined>(undefined);
  const muteRequestRef = useRef(0);
  const recheckRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (recheckRef.current) clearTimeout(recheckRef.current);
    };
  }, []);

  // Posts are only shown against a mute list we trust. fetchMutedList never
  // throws, but after a failure it may hand back a stale or partial list:
  // keep the last good one if we have it, else keep posts hidden and say so.
  // Mutes belong to one account: another account starts over (posts
  // hidden) and a response for an earlier request or account is dropped.
  const loadMuted = useCallback(async (): Promise<void> => {
    const request = ++muteRequestRef.current;
    if (recheckRef.current) clearTimeout(recheckRef.current);
    recheckRef.current = null;
    if (mutedForRef.current !== username) {
      mutedForRef.current = username;
      mutedRef.current = null;
      setMuted(null);
      setMuteError(null);
    }
    // '' is the signed-out viewer: community mutes and shared blacklists only.
    const account = username ?? '';
    const list = await fetchMutedList(account);
    if (!mountedRef.current || request !== muteRequestRef.current) return;
    const failed = didLastMutedListFetchFail(account);
    // Recheck when the cache goes stale (or soon, after a failure), so a
    // screen left open doesn't keep a day-old list.
    const expiresAt = mutedListExpiresAt(account);
    const delay = failed || expiresAt === null ? MUTE_RETRY_MS : Math.max(expiresAt - Date.now(), 0) + 1000;
    recheckRef.current = setTimeout(() => void loadMuted(), delay);
    if (!failed) {
      mutedRef.current = list;
      setMuted(list);
      setMuteError(null);
    } else if (mutedRef.current) {
      mutedRef.current = new Set([...mutedRef.current, ...list]);
      setMuted(mutedRef.current);
    } else {
      setMuteError('Couldn’t load your mute list.');
    }
  }, [username]);

  useEffect(() => {
    void Promise.all([fetchPosts(), loadMuted()]).finally(() => {
      if (mountedRef.current) setFetchedOnce(true);
    });
  }, [fetchPosts, loadMuted]);

  // Timers don't run while the app is suspended: also recheck whenever it
  // comes back to the foreground (a cache hit is free).
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void loadMuted();
    });
    return () => sub.remove();
  }, [loadMuted]);

  const posts = useMemo(
    () => (muted ? feed.posts.filter(p => !muted.has(p.author.toLowerCase()) && !isFilteredOut(p)) : []),
    [feed.posts, muted, isFilteredOut]
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshFeed(), loadMuted()]);
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  }, [refreshFeed, loadMuted]);

  const retry = useCallback(async () => {
    await Promise.all([fetchPosts(), loadMuted()]);
  }, [fetchPosts, loadMuted]);

  return {
    posts,
    allHidden: muted !== null && feed.posts.length > 0 && posts.length === 0,
    loading: feed.loading || !fetchedOnce || (muted === null && !muteError),
    loadingMore: feed.loadingMore,
    error: feed.error,
    muteError,
    loadMoreError: feed.loadMoreError,
    refreshing,
    retry,
    refresh,
    loadMore: feed.loadMore,
  };
}
