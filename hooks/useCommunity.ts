import { useCallback, useEffect, useRef, useState } from 'react';
import {
  fetchCommunity,
  isCommunityName,
  setCommunitySubscription,
  subscribeMembershipChanges,
  type Community,
} from '../services/communityService';

export interface UseCommunityResult {
  community: Community | null;
  loading: boolean;
  error: string | null;
  /** False for a malformed name: there's nothing to retry. */
  valid: boolean;
  joinPending: boolean;
  reload: () => Promise<void>;
  /** Join or leave. Throws if the broadcast fails. */
  toggleJoin: () => Promise<void>;
}

/**
 * One community and the viewer's membership in it. A join/leave that lands
 * while a fetch is in flight wins over that fetch's (older) membership.
 */
export function useCommunity(
  name: string | undefined,
  username: string | null
): UseCommunityResult {
  const [community, setCommunity] = useState<Community | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [joinPending, setJoinPending] = useState(false);
  const requestRef = useRef(0);
  const mountedRef = useRef(true);
  // Bumped on every membership change for this community and account.
  const membershipRevRef = useRef(0);
  // Which community and account `community` was loaded for.
  const shownKeyRef = useRef<string | null>(null);
  // The latest of those changes, for a first load that lands after it.
  const latestChangeRef = useRef<boolean | null>(null);
  const joinPendingRef = useRef(false);

  const valid = isCommunityName(name);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    if (!valid) {
      setLoading(false);
      setError('This community link isn’t valid.');
      return;
    }
    const request = ++requestRef.current;
    const rev = membershipRevRef.current;
    // Another account (or community) than the one shown: its membership
    // doesn't apply, so don't offer Join/Leave on it while this loads.
    const key = `${name}|${username ?? ''}`;
    if (shownKeyRef.current !== key) {
      shownKeyRef.current = key;
      setCommunity(null);
    }
    setLoading(true);
    setError(null);
    try {
      const result = await fetchCommunity(name, username);
      if (!mountedRef.current || request !== requestRef.current) return;
      if (!result) {
        setError('This community doesn’t exist.');
        return;
      }
      setCommunity(prev => {
        // Membership changed after this read started: keep the newer state.
        if (membershipRevRef.current === rev) return result;
        if (prev)
          return {
            ...result,
            subscribed: prev.subscribed,
            subscribers: prev.subscribers,
            role: prev.role,
          };
        // Nothing shown yet (first load): apply the latest change to the result.
        const latest = latestChangeRef.current;
        return latest === null || latest === result.subscribed
          ? result
          : {
              ...result,
              subscribed: latest,
              subscribers: Math.max(0, result.subscribers + (latest ? 1 : -1)),
            };
      });
    } catch (err) {
      console.warn('[useCommunity] load failed:', err);
      if (mountedRef.current && request === requestRef.current)
        setError('Couldn’t load this community.');
    } finally {
      if (mountedRef.current && request === requestRef.current)
        setLoading(false);
    }
  }, [valid, name, username]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    latestChangeRef.current = null;
    return subscribeMembershipChanges(change => {
      if (
        !mountedRef.current ||
        change.account !== username ||
        change.community !== name
      )
        return;
      membershipRevRef.current++;
      latestChangeRef.current = change.subscribed;
      setCommunity(prev =>
        prev && prev.subscribed !== change.subscribed
          ? {
              ...prev,
              subscribed: change.subscribed,
              subscribers: Math.max(
                0,
                prev.subscribers + (change.subscribed ? 1 : -1)
              ),
            }
          : prev
      );
    });
  }, [username, name]);

  const toggleJoin = useCallback(async () => {
    if (!community || !username || joinPendingRef.current) return;
    joinPendingRef.current = true;
    setJoinPending(true);
    try {
      // Success is applied through subscribeMembershipChanges above.
      await setCommunitySubscription(
        username,
        community,
        !community.subscribed
      );
    } finally {
      joinPendingRef.current = false;
      if (mountedRef.current) setJoinPending(false);
    }
  }, [community, username]);

  return { community, loading, error, valid, joinPending, reload, toggleJoin };
}
