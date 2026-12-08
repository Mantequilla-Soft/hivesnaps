import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  fetchCommunities,
  fetchSubscriptions,
  setCommunitySubscription,
  subscribeMembershipChanges,
  type Community,
  type CommunitySubscription,
} from '../services/communityService';

const SEARCH_DEBOUNCE_MS = 350;

export interface UseCommunitiesResult {
  /** Explore list: ranked communities, or search results when `query` is set. */
  communities: Community[];
  /** Communities the signed-in user has joined. */
  joined: CommunitySubscription[];
  query: string;
  setQuery: (query: string) => void;
  /** True while the list doesn't yet reflect `query` (debounce or fetch pending). */
  searching: boolean;
  loading: boolean;
  loadingMore: boolean;
  refreshing: boolean;
  error: string | null;
  joinedLoading: boolean;
  joinedError: string | null;
  /** Names with a join/leave broadcast in flight. */
  pending: ReadonlySet<string>;
  isJoined: (name: string) => boolean;
  toggleMembership: (community: { name: string; title: string }) => Promise<void>;
  loadMore: () => Promise<void>;
  refresh: () => Promise<void>;
}

/**
 * Communities to browse (ranked, searchable, paged) plus the ones the user
 * has joined, with join/leave that updates both at once. Membership changes
 * made elsewhere (the community page) are picked up through
 * subscribeMembershipChanges.
 */
export function useCommunities(username: string | null): UseCommunitiesResult {
  const [communities, setCommunities] = useState<Community[]>([]);
  const [joined, setJoined] = useState<CommunitySubscription[]>([]);
  const [query, setQuery] = useState('');
  // The query the current `communities` were fetched for.
  const [listQuery, setListQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joinedLoading, setJoinedLoading] = useState(false);
  const [joinedError, setJoinedError] = useState<string | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const requestRef = useRef(0);
  const hasMoreRef = useRef(true);
  const loadingMoreRef = useRef(false);
  const mountedRef = useRef(true);
  const pendingRef = useRef(new Set<string>());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadFirstPage = useCallback(
    async (mode: 'initial' | 'refresh') => {
      const request = ++requestRef.current;
      if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const page = await fetchCommunities({ observer: username, query });
        if (!mountedRef.current || request !== requestRef.current) return;
        setCommunities(page.communities);
        setListQuery(query);
        hasMoreRef.current = page.hasMore;
      } catch (err) {
        console.warn('[useCommunities] list failed:', err);
        if (mountedRef.current && request === requestRef.current) setError('Couldn’t load communities.');
      } finally {
        if (mountedRef.current && request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [username, query]
  );

  const loadJoined = useCallback(async () => {
    if (!username) {
      setJoined([]);
      return;
    }
    setJoinedLoading(true);
    setJoinedError(null);
    try {
      const list = await fetchSubscriptions(username);
      if (mountedRef.current) setJoined(list);
    } catch (err) {
      console.warn('[useCommunities] subscriptions failed:', err);
      if (mountedRef.current) setJoinedError('Couldn’t load your communities.');
    } finally {
      if (mountedRef.current) setJoinedLoading(false);
    }
  }, [username]);

  // First page: right away on mount, debounced while typing a search.
  const firstLoadRef = useRef(true);
  useEffect(() => {
    if (firstLoadRef.current) {
      firstLoadRef.current = false;
      void loadFirstPage('initial');
      return;
    }
    const timer = setTimeout(() => void loadFirstPage('initial'), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [loadFirstPage]);

  useEffect(() => {
    void loadJoined();
  }, [loadJoined]);

  const loadMore = useCallback(async () => {
    if (loadingMoreRef.current || !hasMoreRef.current || loading || communities.length === 0) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const request = requestRef.current;
    try {
      const last = communities[communities.length - 1].name;
      const page = await fetchCommunities({ observer: username, query, last });
      if (!mountedRef.current || request !== requestRef.current) return;
      setCommunities(prev => {
        const seen = new Set(prev.map(c => c.name));
        return [...prev, ...page.communities.filter(c => !seen.has(c.name))];
      });
      hasMoreRef.current = page.hasMore;
    } catch (err) {
      console.warn('[useCommunities] load more failed:', err);
    } finally {
      loadingMoreRef.current = false;
      if (mountedRef.current) setLoadingMore(false);
    }
  }, [communities, loading, username, query]);

  const refresh = useCallback(async () => {
    await Promise.all([loadFirstPage('refresh'), loadJoined()]);
  }, [loadFirstPage, loadJoined]);

  // Apply a membership change to both lists.
  const applyChange = useCallback((name: string, title: string, subscribed: boolean) => {
    setCommunities(prev =>
      prev.map(c =>
        c.name !== name || c.subscribed === subscribed
          ? c
          : { ...c, subscribed, subscribers: Math.max(0, c.subscribers + (subscribed ? 1 : -1)) }
      )
    );
    setJoined(prev => {
      const without = prev.filter(s => s.name !== name);
      return subscribed ? [{ name, title, role: 'member' }, ...without] : without;
    });
  }, []);

  useEffect(
    () =>
      subscribeMembershipChanges(change => {
        if (!mountedRef.current || change.account !== username) return;
        applyChange(change.community, change.title, change.subscribed);
      }),
    [username, applyChange]
  );

  // Both lists carry membership (the explore list via its observer context),
  // so a failed subscriptions fetch doesn't make every button read "Join".
  const joinedNames = useMemo(() => {
    const names = new Set(joined.map(s => s.name));
    for (const c of communities) if (c.subscribed) names.add(c.name);
    return names;
  }, [joined, communities]);
  const isJoined = useCallback((name: string) => joinedNames.has(name), [joinedNames]);

  const toggleMembership = useCallback(
    async (community: { name: string; title: string }) => {
      if (!username) throw new Error('Log in to join communities.');
      if (pendingRef.current.has(community.name)) return;
      const next = !joinedNames.has(community.name);
      pendingRef.current.add(community.name);
      setPending(new Set(pendingRef.current));
      try {
        // The service notifies subscribeMembershipChanges on success, which
        // updates both lists (here and in any other mounted screen).
        await setCommunitySubscription(username, community, next);
      } finally {
        pendingRef.current.delete(community.name);
        if (mountedRef.current) setPending(new Set(pendingRef.current));
      }
    },
    [username, joinedNames]
  );

  return {
    communities,
    joined,
    query,
    setQuery,
    searching: query.trim() !== listQuery.trim(),
    loading,
    loadingMore,
    refreshing,
    error,
    joinedLoading,
    joinedError,
    pending,
    isJoined,
    toggleMembership,
    loadMore,
    refresh,
  };
}
