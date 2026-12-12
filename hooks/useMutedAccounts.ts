import { useCallback, useEffect } from 'react';
import { useMutedList } from '../store/context';
import { fetchMutedList, didLastMutedListFetchFail, mutedListExpiresAt } from '../services/HiveMuteService';
import { CACHE_DURATIONS } from '../store/types';

export interface UseMutedAccountsResult {
  /** Last known muted accounts (lowercase), or null before the first load. */
  mutedList: string[] | null;
  /** Reloads the list if its cache has gone stale. Never throws. */
  reloadMutedList: () => Promise<void>;
}

/**
 * The accounts to hide for `username` (or for a signed-out viewer), shared
 * between screens through the app store. Loads the list when it's missing,
 * stale or invalidated by a mute/unmute; until the new one arrives the last
 * known list stays in place, so muted authors don't reappear meanwhile.
 */
export function useMutedAccounts(username: string | null | undefined): UseMutedAccountsResult {
  const name = username ?? '';
  const { mutedList, needsRefresh, setMutedList } = useMutedList(name);

  const reloadMutedList = useCallback(async () => {
    const accounts = await fetchMutedList(name);
    // Keep it as long as the service does. After a failed fetch there's no
    // valid expiry: retry soon instead of trusting the result for a day.
    const expiresAt = didLastMutedListFetchFail(name) ? null : mutedListExpiresAt(name);
    const ttl = Math.max(expiresAt === null ? 0 : expiresAt - Date.now(), CACHE_DURATIONS.MUTED_LIST_RETRY);
    setMutedList(Array.from(accounts), ttl);
  }, [name, setMutedList]);

  useEffect(() => {
    if (needsRefresh) void reloadMutedList();
  }, [needsRefresh, reloadMutedList]);

  return { mutedList, reloadMutedList };
}
