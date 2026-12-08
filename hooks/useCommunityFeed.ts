import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useContentFilter } from '@snapie/content-filter/react';
import { useBlogFeed, type BlogFeedSort, type BlogPost } from './useBlogFeed';
import { contentFilterStore } from '../services/contentFilter';
import { didLastMutedListFetchFail, fetchMutedList } from '../services/HiveMuteService';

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

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Posts are only shown against a mute list we trust. fetchMutedList never
  // throws, but after a failure it may hand back a stale or partial list:
  // keep the last good one if we have it, else keep posts hidden and say so.
  const loadMuted = useCallback(async () => {
    if (!username) {
      mutedRef.current = new Set();
      setMuted(mutedRef.current);
      return;
    }
    const list = await fetchMutedList(username);
    if (!mountedRef.current) return;
    if (!didLastMutedListFetchFail(username)) {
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

  // The mute cache expires after a day; recheck it whenever the app comes
  // back to the foreground (a cache hit is free) so a long-open screen
  // picks up a reload instead of holding a stale list forever.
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
