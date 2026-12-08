import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useContentFilter } from '@snapie/content-filter/react';
import { useBlogFeed, type BlogFeedSort, type BlogPost } from './useBlogFeed';
import { contentFilterStore } from '../services/contentFilter';
import { fetchMutedList } from '../services/HiveMuteService';

export interface UseCommunityFeedResult {
  /** Posts that pass the viewer's mutes and content filters. */
  posts: BlogPost[];
  /** Posts were fetched but every one of them is hidden. */
  allHidden: boolean;
  /** Spinner state: true until the first page and the mute list are in. */
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  loadMoreError: string | null;
  refreshing: boolean;
  retry: () => Promise<void>;
  refresh: () => Promise<void>;
  loadMore: () => Promise<void>;
}

/**
 * A community's posts for one sort, hiding muted authors and content
 * filters like the home feed. The mute list comes from HiveMuteService
 * (cached, refetched once stale) and posts stay hidden until it has loaded,
 * so a muted author can't flash in.
 */
export function useCommunityFeed(tag: string, sort: BlogFeedSort, username: string | null): UseCommunityFeedResult {
  const feed = useBlogFeed({ tag, sort });
  const { fetchPosts, refresh: refreshFeed } = feed;
  const { filter: isFilteredOut } = useContentFilter(contentFilterStore);
  const [muted, setMuted] = useState<ReadonlySet<string> | null>(null);
  const [fetchedOnce, setFetchedOnce] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // fetchMutedList never throws; signed out there's nothing to hide.
  const loadMuted = useCallback(async () => {
    const list = username ? await fetchMutedList(username) : new Set<string>();
    if (mountedRef.current) setMuted(list);
  }, [username]);

  useEffect(() => {
    void Promise.all([fetchPosts(), loadMuted()]).finally(() => {
      if (mountedRef.current) setFetchedOnce(true);
    });
  }, [fetchPosts, loadMuted]);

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

  return {
    posts,
    allHidden: muted !== null && feed.posts.length > 0 && posts.length === 0,
    loading: feed.loading || !fetchedOnce || muted === null,
    loadingMore: feed.loadingMore,
    error: feed.error,
    loadMoreError: feed.loadMoreError,
    refreshing,
    retry: fetchPosts,
    refresh,
    loadMore: feed.loadMore,
  };
}
