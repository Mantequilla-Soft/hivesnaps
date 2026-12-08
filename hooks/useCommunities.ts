import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyEditsToCommunities,
  applyEditsToJoined,
  fetchCommunities,
  fetchSubscriptions,
  setCommunitySubscription,
  subscribeMembershipChanges,
  type Community,
  type CommunitySubscription,
  type MembershipEdit,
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
  /** The query the shown `communities` belong to. */
  listQuery: string;
  loading: boolean;
  loadingMore: boolean;
  /**
   * The last page added nothing visible (all NSFW) but there are more: a
   * list paging on scroll won't ask again by itself, so offer `loadMore`.
   */
  stalled: boolean;
  refreshing: boolean;
  error: string | null;
  joinedLoading: boolean;
  joinedError: string | null;
  /** The first Joined load for this account has finished (success or not). */
  joinedReady: boolean;
  /**
   * This account's memberships are known: its Joined list or its own
   * Explore page has loaded. Until then Join/Leave can't tell which to send.
   */
  membershipKnown: boolean;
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
  const [listQuery, setListQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [stalled, setStalled] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joinedLoading, setJoinedLoading] = useState(false);
  const [joinedError, setJoinedError] = useState<string | null>(null);
  const [joinedReady, setJoinedReady] = useState(!username);
  // The account whose Joined list / Explore page last loaded successfully.
  const [joinedFor, setJoinedFor] = useState<string | null>(null);
  const [exploreFor, setExploreFor] = useState<string | null>(null);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const requestRef = useRef(0);
  const joinedRequestRef = useRef(0);
  const cursorRef = useRef<string | null>(null);
  const hasMoreRef = useRef(true);
  const loadingMoreRef = useRef(false);
  const mountedRef = useRef(true);
  const pendingRef = useRef(new Set<string>());
  const usernameRef = useRef(username);
  usernameRef.current = username;

  // Join/leave edits for this account, numbered in order, so a read that
  // started before an edit can have it re-applied to its response.
  const editsRef = useRef<{ seq: number; edit: MembershipEdit }[]>([]);
  const editSeqRef = useRef(0);
  const editsSince = (seq: number): MembershipEdit[] =>
    editsRef.current.filter(e => e.seq > seq).map(e => e.edit);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadFirstPage = useCallback(
    async (mode: 'initial' | 'refresh') => {
      const request = ++requestRef.current;
      const editSeq = editSeqRef.current;
      if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const page = await fetchCommunities({ observer: username, query });
        if (!mountedRef.current || request !== requestRef.current) return;
        setCommunities(applyEditsToCommunities(page.communities, editsSince(editSeq)));
        setListQuery(query);
        setExploreFor(username);
        cursorRef.current = page.cursor;
        hasMoreRef.current = page.hasMore;
        setStalled(page.hasMore && page.communities.length === 0);
      } catch (err) {
        console.warn('[useCommunities] list failed:', err);
        if (mountedRef.current && request === requestRef.current) {
          setError(query.trim() ? 'Couldn’t search communities.' : 'Couldn’t load communities.');
        }
      } finally {
        if (mountedRef.current && request === requestRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [username, query]
  );

  // A different account sees a different Joined list and membership flags:
  // drop the old account's before loading anything for the new one.
  const firstAccountRef = useRef(true);
  useEffect(() => {
    if (firstAccountRef.current) {
      firstAccountRef.current = false;
      return;
    }
    joinedRequestRef.current++;
    // Old Explore reads carry the old account's observer flags: drop them,
    // and clear the flags already shown until the new account's page lands.
    requestRef.current++;
    setCommunities(prev =>
      prev.map(c => (c.subscribed || c.role !== 'guest' ? { ...c, subscribed: false, role: 'guest' } : c))
    );
    editsRef.current = [];
    setJoinedFor(null);
    setExploreFor(null);
    setJoined([]);
    setJoinedError(null);
    setJoinedReady(!username);
  }, [username]);

  const loadJoined = useCallback(async () => {
    const request = ++joinedRequestRef.current;
    const account = username;
    if (!account) {
      setJoined([]);
      setJoinedLoading(false);
      setJoinedReady(true);
      return;
    }
    const editSeq = editSeqRef.current;
    setJoinedLoading(true);
    setJoinedError(null);
    // Only the latest request for the current account may touch state.
    const current = () => mountedRef.current && request === joinedRequestRef.current && usernameRef.current === account;
    try {
      const list = await fetchSubscriptions(account);
      if (current()) {
        setJoined(applyEditsToJoined(list, editsSince(editSeq)));
        setJoinedFor(account);
      }
    } catch (err) {
      console.warn('[useCommunities] subscriptions failed:', err);
      if (current()) setJoinedError('Couldn’t load your communities.');
    } finally {
      if (current()) {
        setJoinedLoading(false);
        setJoinedReady(true);
      }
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
    if (loadingMoreRef.current || !hasMoreRef.current || loading || !cursorRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const request = requestRef.current;
    const editSeq = editSeqRef.current;
    try {
      const page = await fetchCommunities({ observer: username, query, last: cursorRef.current });
      if (!mountedRef.current || request !== requestRef.current) return;
      const fresh = applyEditsToCommunities(page.communities, editsSince(editSeq));
      setCommunities(prev => {
        const seen = new Set(prev.map(c => c.name));
        return [...prev, ...fresh.filter(c => !seen.has(c.name))];
      });
      cursorRef.current = page.cursor;
      hasMoreRef.current = page.hasMore;
      setStalled(page.hasMore && page.communities.length === 0);
    } catch (err) {
      console.warn('[useCommunities] load more failed:', err);
    } finally {
      loadingMoreRef.current = false;
      if (mountedRef.current) setLoadingMore(false);
    }
  }, [loading, username, query]);

  const refresh = useCallback(async () => {
    await Promise.all([loadFirstPage('refresh'), loadJoined()]);
  }, [loadFirstPage, loadJoined]);

  useEffect(
    () =>
      subscribeMembershipChanges(change => {
        if (!mountedRef.current || change.account !== usernameRef.current) return;
        const edit: MembershipEdit = { community: change.community, title: change.title, subscribed: change.subscribed };
        editsRef.current.push({ seq: ++editSeqRef.current, edit });
        setCommunities(prev => applyEditsToCommunities(prev, [edit]));
        setJoined(prev => applyEditsToJoined(prev, [edit]));
      }),
    []
  );

  // Both lists carry membership (the explore list via its observer context),
  // so a failed subscriptions fetch doesn't make every button read "Join".
  const joinedNames = useMemo(() => {
    const names = new Set(joined.map(s => s.name));
    for (const c of communities) if (c.subscribed) names.add(c.name);
    return names;
  }, [joined, communities]);
  const isJoined = useCallback((name: string) => joinedNames.has(name), [joinedNames]);

  const membershipKnown = !!username && (joinedFor === username || exploreFor === username);

  const toggleMembership = useCallback(
    async (community: { name: string; title: string }) => {
      if (!username) throw new Error('Log in to join communities.');
      // Not knowing whether they're a member, we can't pick join or leave.
      if (!membershipKnown || pendingRef.current.has(community.name)) return;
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
    [username, joinedNames, membershipKnown]
  );

  return {
    communities,
    joined,
    query,
    setQuery,
    searching: query.trim() !== listQuery.trim(),
    listQuery,
    loading,
    loadingMore,
    stalled,
    refreshing,
    error,
    joinedLoading,
    joinedError,
    joinedReady,
    membershipKnown,
    pending,
    isJoined,
    toggleMembership,
    loadMore,
    refresh,
  };
}
