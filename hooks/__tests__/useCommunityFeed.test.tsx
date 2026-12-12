jest.mock('../../services/HiveClient', () => ({ getClient: jest.fn() }));
jest.mock('../../services/AvatarService', () => ({ avatarService: { getAvatarUrl: jest.fn(async () => ({ url: 'a' })) } }));
jest.mock('@ecency/render-helper', () => ({ catchPostImage: jest.fn(() => null) }));
jest.mock('../../services/HiveMuteService', () => ({ fetchMutedList: jest.fn(), didLastMutedListFetchFail: jest.fn(() => false), mutedListExpiresAt: jest.fn(() => null) }));
jest.mock('../../services/contentFilter', () => ({ contentFilterStore: {} }));
const mockIsFilteredOut = jest.fn((_post: unknown) => false);
jest.mock('@snapie/content-filter/react', () => ({ useContentFilter: () => ({ filter: mockIsFilteredOut }) }));

import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { useCommunityFeed, UseCommunityFeedResult } from '../useCommunityFeed';
import { getClient } from '../../services/HiveClient';
import { didLastMutedListFetchFail, fetchMutedList, mutedListExpiresAt } from '../../services/HiveMuteService';

const mockCall = jest.fn();
(getClient as jest.Mock).mockReturnValue({ call: mockCall });

const post = (author: string, permlink: string) => ({ author, permlink, title: 't', body: 'b', json_metadata: '{}', created: '2026-01-01T00:00:00' });

const mounted: ReactTestRenderer[] = [];
afterEach(() => act(() => { mounted.splice(0).forEach(r => r.unmount()); }));

function render(username: string | null) {
  const c: { result: UseCommunityFeedResult } = { result: null as unknown as UseCommunityFeedResult };
  const T = () => { c.result = useCommunityFeed('hive-1', 'trending', username); return null; };
  act(() => { mounted.push(create(React.createElement(T))); });
  return c;
}
const flush = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });

beforeEach(() => {
  jest.clearAllMocks();
  mockIsFilteredOut.mockImplementation(() => false);
  (didLastMutedListFetchFail as jest.Mock).mockReturnValue(false);
});

it('fetches the community and sort, and hides muted authors case-insensitively', async () => {
  mockCall.mockResolvedValueOnce([post('Alice', 'a'), post('bob', 'b')]);
  (fetchMutedList as jest.Mock).mockResolvedValueOnce(new Set(['alice']));
  const hook = render('me');
  await flush();
  expect(mockCall).toHaveBeenCalledWith('bridge', 'get_ranked_posts', expect.objectContaining({ tag: 'hive-1', sort: 'trending' }));
  expect(fetchMutedList).toHaveBeenCalledWith('me');
  expect(hook.result.posts.map(p => p.author)).toEqual(['bob']);
  expect(hook.result.loading).toBe(false);
});

it('shows nothing until the mute list is in', async () => {
  mockCall.mockResolvedValueOnce([post('alice', 'a')]);
  let resolveMuted!: (s: Set<string>) => void;
  (fetchMutedList as jest.Mock).mockImplementationOnce(() => new Promise(r => { resolveMuted = r; }));
  const hook = render('me');
  await flush();
  expect(hook.result.posts).toEqual([]);
  expect(hook.result.loading).toBe(true);
  await act(async () => { resolveMuted(new Set(['alice'])); await Promise.resolve(); });
  expect(hook.result.posts).toEqual([]);
  expect(hook.result.allHidden).toBe(true);
});

it('applies content filters, and the signed-out mute list when signed out', async () => {
  mockCall.mockResolvedValueOnce([post('alice', 'a'), post('bob', 'b'), post('spammer', 's')]);
  (fetchMutedList as jest.Mock).mockResolvedValueOnce(new Set(['spammer']));
  mockIsFilteredOut.mockImplementation((p: any) => p.author === 'bob');
  const hook = render(null);
  await flush();
  expect(fetchMutedList).toHaveBeenCalledWith('');
  expect(hook.result.posts.map(p => p.author)).toEqual(['alice']);
  expect(hook.result.allHidden).toBe(false);
});

it('refresh reloads both posts and the mute list', async () => {
  mockCall.mockResolvedValue([post('bob', 'b')]);
  (fetchMutedList as jest.Mock).mockResolvedValue(new Set());
  const hook = render('me');
  await flush();
  (fetchMutedList as jest.Mock).mockResolvedValueOnce(new Set(['bob']));
  await act(async () => { await hook.result.refresh(); });
  expect(fetchMutedList).toHaveBeenCalledTimes(2);
  expect(hook.result.posts).toEqual([]);
  expect(hook.result.refreshing).toBe(false);
});

it('keeps posts hidden and reports it when no trusted mute list could load', async () => {
  mockCall.mockResolvedValue([post('alice', 'a')]);
  (fetchMutedList as jest.Mock).mockResolvedValueOnce(new Set());
  (didLastMutedListFetchFail as jest.Mock).mockReturnValueOnce(true);
  const hook = render('me');
  await flush();
  expect(hook.result.posts).toEqual([]);
  expect(hook.result.loading).toBe(false);
  expect(hook.result.muteError).toBeTruthy();

  (fetchMutedList as jest.Mock).mockResolvedValueOnce(new Set(['alice']));
  await act(async () => { await hook.result.retry(); });
  expect(hook.result.muteError).toBeNull();
  expect(hook.result.allHidden).toBe(true);
});

it('a failed reload keeps the mutes it already had', async () => {
  mockCall.mockResolvedValue([post('alice', 'a'), post('bob', 'b')]);
  (fetchMutedList as jest.Mock).mockResolvedValueOnce(new Set(['alice']));
  const hook = render('me');
  await flush();
  expect(hook.result.posts.map(p => p.author)).toEqual(['bob']);

  // Half the reload failed: the service hands back only the other half.
  (fetchMutedList as jest.Mock).mockResolvedValueOnce(new Set(['bob']));
  (didLastMutedListFetchFail as jest.Mock).mockReturnValueOnce(true);
  await act(async () => { await hook.result.refresh(); });
  expect(hook.result.posts).toEqual([]);
  expect(hook.result.muteError).toBeNull();
});

it('mutes belong to one account: a switch starts over and old responses are dropped', async () => {
  mockCall.mockResolvedValue([post('alice', 'a'), post('bob', 'b')]);
  (fetchMutedList as jest.Mock).mockResolvedValueOnce(new Set(['alice']));
  const c: { result: UseCommunityFeedResult } = { result: null as unknown as UseCommunityFeedResult };
  const T = ({ user }: { user: string }) => { c.result = useCommunityFeed('hive-1', 'trending', user); return null; };
  let r!: ReactTestRenderer;
  act(() => { r = create(React.createElement(T, { user: 'me' })); });
  mounted.push(r);
  await flush();
  expect(c.result.posts.map(p => p.author)).toEqual(['bob']);

  // Switch to "other", whose mute fetch fails: nothing of "me"'s list may be
  // trusted for them, so posts stay hidden.
  (fetchMutedList as jest.Mock).mockResolvedValueOnce(new Set());
  (didLastMutedListFetchFail as jest.Mock).mockReturnValueOnce(true);
  act(() => { r.update(React.createElement(T, { user: 'other' })); });
  await flush();
  expect(c.result.posts).toEqual([]);
  expect(c.result.muteError).toBeTruthy();

  // A late answer for an earlier request doesn't land over a newer one.
  let resolveOld!: (s: Set<string>) => void;
  (fetchMutedList as jest.Mock).mockImplementationOnce(() => new Promise(res => { resolveOld = res; }));
  let first!: Promise<void>;
  act(() => { first = c.result.retry(); });
  (fetchMutedList as jest.Mock).mockResolvedValueOnce(new Set(['bob']));
  await act(async () => { await c.result.retry(); });
  expect(c.result.posts.map(p => p.author)).toEqual(['alice']);
  await act(async () => { resolveOld(new Set()); await first; });
  expect(c.result.posts.map(p => p.author)).toEqual(['alice']);
});

it('rechecks the mute list when its cache goes stale', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(1_000_000);
  mockCall.mockResolvedValue([post('bob', 'b')]);
  (fetchMutedList as jest.Mock).mockResolvedValueOnce(new Set());
  (mutedListExpiresAt as jest.Mock).mockReturnValue(1_000_000 + 60_000);
  const hook = render('me');
  await flush();
  expect(hook.result.posts.map(p => p.author)).toEqual(['bob']);
  expect(fetchMutedList).toHaveBeenCalledTimes(1);

  // Bob was muted elsewhere; the list is refetched once the cache expires.
  (fetchMutedList as jest.Mock).mockResolvedValueOnce(new Set(['bob']));
  await act(async () => { jest.advanceTimersByTime(61_000); await Promise.resolve(); await Promise.resolve(); });
  expect(fetchMutedList).toHaveBeenCalledTimes(2);
  expect(hook.result.posts).toEqual([]);
  jest.useRealTimers();
});
