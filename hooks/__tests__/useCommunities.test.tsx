jest.mock('../../services/HiveClient', () => ({ getClient: jest.fn() }));
jest.mock('../../services/HiveFollowService', () => ({ broadcastPostingJson: jest.fn() }));

import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { useCommunities, UseCommunitiesResult } from '../useCommunities';
import { getClient } from '../../services/HiveClient';
import { broadcastPostingJson } from '../../services/HiveFollowService';
import { setCommunitySubscription } from '../../services/communityService';

const mockCall = jest.fn();
(getClient as jest.Mock).mockReturnValue({ call: mockCall });

const community = (name: string, subscribed = false, subscribers = 10) => ({
  name,
  title: `T ${name}`,
  about: '',
  subscribers,
  context: { subscribed, role: subscribed ? 'member' : 'guest' },
});

/** Route bridge calls by method so call order doesn't matter. */
function mockBridge(handlers: { list?: () => unknown; subs?: () => unknown }) {
  mockCall.mockImplementation((_api: string, method: string) => {
    if (method === 'list_communities') return Promise.resolve(handlers.list?.() ?? []);
    if (method === 'list_all_subscriptions') return Promise.resolve(handlers.subs?.() ?? []);
    return Promise.reject(new Error(`unexpected ${method}`));
  });
}

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

const mounted: ReactTestRenderer[] = [];
afterEach(() => {
  act(() => { mounted.splice(0).forEach(r => r.unmount()); });
});

function render(username: string | null) {
  const container: { result: UseCommunitiesResult; renderer: ReactTestRenderer } = {
    result: null as unknown as UseCommunitiesResult,
    renderer: null as unknown as ReactTestRenderer,
  };
  const TestComponent = () => { container.result = useCommunities(username); return null; };
  act(() => { container.renderer = create(React.createElement(TestComponent)); });
  mounted.push(container.renderer);
  return container;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  (broadcastPostingJson as jest.Mock).mockResolvedValue(undefined);
});

it('loads the explore list and the joined list', async () => {
  mockBridge({
    list: () => [community('hive-1'), community('hive-2', true)],
    subs: () => [['hive-3', 'Three', 'admin', '']],
  });
  const hook = render('me');
  await flush();
  expect(hook.result.communities.map(c => c.name)).toEqual(['hive-1', 'hive-2']);
  expect(hook.result.joined).toEqual([{ name: 'hive-3', title: 'Three', role: 'admin' }]);
  // Joined comes from either list.
  expect(hook.result.isJoined('hive-2')).toBe(true);
  expect(hook.result.isJoined('hive-3')).toBe(true);
  expect(hook.result.isJoined('hive-1')).toBe(false);
  expect(hook.result.loading).toBe(false);
});

it('joining updates both lists and the member count', async () => {
  mockBridge({ list: () => [community('hive-1', false, 10)], subs: () => [] });
  const hook = render('me');
  await flush();

  await act(async () => { await hook.result.toggleMembership({ name: 'hive-1', title: 'T hive-1' }); });
  expect(broadcastPostingJson).toHaveBeenCalledWith('me', 'community', ['subscribe', { community: 'hive-1' }]);
  expect(hook.result.isJoined('hive-1')).toBe(true);
  expect(hook.result.joined[0]).toMatchObject({ name: 'hive-1' });
  expect(hook.result.communities[0]).toMatchObject({ subscribed: true, subscribers: 11 });

  await act(async () => { await hook.result.toggleMembership({ name: 'hive-1', title: 'T hive-1' }); });
  expect(broadcastPostingJson).toHaveBeenLastCalledWith('me', 'community', ['unsubscribe', { community: 'hive-1' }]);
  expect(hook.result.isJoined('hive-1')).toBe(false);
  expect(hook.result.joined).toEqual([]);
  expect(hook.result.communities[0]).toMatchObject({ subscribed: false, subscribers: 10 });
});

it('a failed join leaves state alone and clears the pending flag', async () => {
  mockBridge({ list: () => [community('hive-1')], subs: () => [] });
  (broadcastPostingJson as jest.Mock).mockRejectedValueOnce(new Error('No posting key'));
  const hook = render('me');
  await flush();
  await act(async () => {
    await expect(hook.result.toggleMembership({ name: 'hive-1', title: 'T' })).rejects.toThrow('No posting key');
  });
  expect(hook.result.isJoined('hive-1')).toBe(false);
  expect(hook.result.pending.size).toBe(0);
});

it('picks up joins made on another screen for the same account only', async () => {
  mockBridge({ list: () => [community('hive-1')], subs: () => [] });
  const hook = render('me');
  await flush();
  await act(async () => { await setCommunitySubscription('someone-else', { name: 'hive-1', title: 'T' }, true); });
  expect(hook.result.isJoined('hive-1')).toBe(false);
  await act(async () => { await setCommunitySubscription('me', { name: 'hive-1', title: 'T' }, true); });
  expect(hook.result.isJoined('hive-1')).toBe(true);
});

it('appends the next page after the last community, skipping duplicates', async () => {
  const first = Array.from({ length: 20 }, (_, i) => community(`hive-${i}`));
  let page = 0;
  mockBridge({ list: () => (page++ === 0 ? first : [community('hive-19'), community('hive-20')]), subs: () => [] });
  const hook = render(null);
  await flush();
  await act(async () => { await hook.result.loadMore(); });
  expect(mockCall).toHaveBeenLastCalledWith('bridge', 'list_communities', expect.objectContaining({ last: 'hive-19' }));
  expect(hook.result.communities).toHaveLength(21);
});

it('debounces search and refuses to join when signed out', async () => {
  jest.useFakeTimers();
  mockBridge({ list: () => [community('hive-1')] });
  const hook = render(null);
  await act(async () => { await Promise.resolve(); });
  act(() => { hook.result.setQuery('pho'); });
  act(() => { hook.result.setQuery('photo'); });
  // Results are still the unfiltered list until the debounced search lands.
  expect(hook.result.searching).toBe(true);
  await act(async () => { jest.advanceTimersByTime(400); await Promise.resolve(); });
  expect(hook.result.searching).toBe(false);
  const searches = mockCall.mock.calls.filter(c => c[2]?.query);
  expect(searches).toHaveLength(1);
  expect(searches[0][2]).toMatchObject({ query: 'photo' });
  // No subscriptions call without an account.
  expect(mockCall.mock.calls.some(c => c[1] === 'list_all_subscriptions')).toBe(false);
  await expect(hook.result.toggleMembership({ name: 'hive-1', title: 'T' })).rejects.toThrow('Log in');
});

it('pages past all-NSFW pages without waiting for a scroll that never comes', async () => {
  // A FlatList only fires onEndReached again once its content grows, so an
  // empty page must not reach the screen: first load and loadMore both
  // skip ahead to the next visible rows.
  const nsfw = (from: number) => Array.from({ length: 20 }, (_, i) => ({ ...community(`hive-n${from + i}`), is_nsfw: true }));
  const pages = [nsfw(0), [community('hive-a'), ...nsfw(100).slice(1)], nsfw(200), nsfw(300), [community('hive-b')]];
  let page = 0;
  mockBridge({ list: () => pages[page++], subs: () => [] });
  const hook = render(null);
  await flush();
  expect(hook.result.communities.map(c => c.name)).toEqual(['hive-a']);
  await act(async () => { await hook.result.loadMore(); });
  expect(mockCall).toHaveBeenLastCalledWith('bridge', 'list_communities', expect.objectContaining({ last: 'hive-n319' }));
  expect(hook.result.communities.map(c => c.name)).toEqual(['hive-a', 'hive-b']);
});

it('reports a stalled list past the skip limit, and loadMore carries on from there', async () => {
  const nsfw = (from: number) => Array.from({ length: 20 }, (_, i) => ({ ...community(`hive-n${from + i}`), is_nsfw: true }));
  // Seven hidden pages before the first visible one (the service skips 5 per call).
  const pages: unknown[][] = [0, 1, 2, 3, 4, 5, 6].map(i => nsfw(i * 100));
  pages.push([community('hive-a'), ...nsfw(700).slice(1)]);
  // Then, after a visible page, another seven hidden pages and a last one.
  pages.push(...[8, 9, 10, 11, 12, 13, 14].map(i => nsfw(i * 100)), [community('hive-b')]);
  let page = 0;
  mockBridge({ list: () => pages[page++], subs: () => [] });
  const hook = render(null);
  await flush();
  expect(hook.result.communities).toEqual([]);
  expect(hook.result.stalled).toBe(true);

  await act(async () => { await hook.result.loadMore(); });
  expect(hook.result.communities.map(c => c.name)).toEqual(['hive-a']);
  expect(hook.result.stalled).toBe(false);

  await act(async () => { await hook.result.loadMore(); });
  expect(hook.result.communities.map(c => c.name)).toEqual(['hive-a']);
  expect(hook.result.stalled).toBe(true);
  await act(async () => { await hook.result.loadMore(); });
  expect(hook.result.communities.map(c => c.name)).toEqual(['hive-a', 'hive-b']);
  expect(hook.result.stalled).toBe(false);
  expect(page).toBe(pages.length);
});

it('a subscriptions read that started before a leave does not bring it back', async () => {
  let resolveSubs!: (rows: unknown) => void;
  let subsCalls = 0;
  mockCall.mockImplementation((_api: string, method: string) => {
    if (method === 'list_communities') return Promise.resolve([community('hive-1', true)]);
    if (method === 'list_all_subscriptions') {
      subsCalls++;
      if (subsCalls === 1) return Promise.resolve([['hive-1', 'One', 'member', '']]);
      return new Promise(r => { resolveSubs = r; });
    }
    return Promise.reject(new Error(method));
  });
  const hook = render('me');
  await flush();
  expect(hook.result.isJoined('hive-1')).toBe(true);

  // Refresh starts (subscriptions read in flight), then the user leaves.
  let refreshDone!: Promise<void>;
  act(() => { refreshDone = hook.result.refresh(); });
  await act(async () => { await hook.result.toggleMembership({ name: 'hive-1', title: 'One' }); });
  expect(hook.result.isJoined('hive-1')).toBe(false);

  // The stale read (still listing hive-1) lands afterwards.
  await act(async () => { resolveSubs([['hive-1', 'One', 'member', '']]); await refreshDone; });
  expect(hook.result.joined).toEqual([]);
  expect(hook.result.isJoined('hive-1')).toBe(false);
});

it('switching accounts drops the old Joined list and ignores its late response', async () => {
  let resolveOld!: (rows: unknown) => void;
  mockCall.mockImplementation((_api: string, method: string, params: { account?: string }) => {
    if (method === 'list_communities') return Promise.resolve([]);
    if (method === 'list_all_subscriptions') {
      if (params.account === 'alice') return new Promise(r => { resolveOld = r; });
      return Promise.reject(new Error('down'));
    }
    return Promise.reject(new Error(method));
  });
  const container: { result: UseCommunitiesResult } = { result: null as unknown as UseCommunitiesResult };
  const TestComponent = ({ user }: { user: string }) => { container.result = useCommunities(user); return null; };
  let renderer!: ReactTestRenderer;
  act(() => { renderer = create(React.createElement(TestComponent, { user: 'alice' })); });
  mounted.push(renderer);
  await flush();
  expect(container.result.joinedReady).toBe(false);

  act(() => { renderer.update(React.createElement(TestComponent, { user: 'bob' })); });
  await flush();
  // Bob's own read failed: no list, an error, and ready to pick a tab.
  expect(container.result.joined).toEqual([]);
  expect(container.result.joinedError).toBeTruthy();
  expect(container.result.joinedReady).toBe(true);

  // Alice's read finally resolves: must not show up for Bob.
  await act(async () => { resolveOld([['hive-1', 'One', 'admin', '']]); await Promise.resolve(); });
  expect(container.result.joined).toEqual([]);
  expect(container.result.isJoined('hive-1')).toBe(false);
});

it('switching accounts drops the old account’s Explore flags, even if the new Explore read fails', async () => {
  jest.useFakeTimers();
  let resolveOldPage!: (rows: unknown) => void;
  mockCall.mockImplementation((_api: string, method: string, params: { observer?: string; account?: string; last?: string }) => {
    if (method === 'list_all_subscriptions') return Promise.resolve([]);
    if (method !== 'list_communities') return Promise.reject(new Error(method));
    if (params.observer === 'alice' && params.last) return new Promise(r => { resolveOldPage = r; });
    if (params.observer === 'alice') return Promise.resolve(Array.from({ length: 20 }, (_, i) => community(`hive-${i}`, i === 0)));
    return Promise.reject(new Error('down'));
  });
  const container: { result: UseCommunitiesResult } = { result: null as unknown as UseCommunitiesResult };
  const TestComponent = ({ user }: { user: string }) => { container.result = useCommunities(user); return null; };
  let renderer!: ReactTestRenderer;
  act(() => { renderer = create(React.createElement(TestComponent, { user: 'alice' })); });
  mounted.push(renderer);
  await flush();
  expect(container.result.isJoined('hive-0')).toBe(true);
  // Alice starts paging; the page is still in flight at the switch.
  act(() => { void container.result.loadMore(); });

  act(() => { renderer.update(React.createElement(TestComponent, { user: 'bob' })); });
  expect(container.result.isJoined('hive-0')).toBe(false);
  await act(async () => { jest.advanceTimersByTime(400); await Promise.resolve(); await Promise.resolve(); });
  expect(container.result.error).toBeTruthy();
  expect(container.result.isJoined('hive-0')).toBe(false);

  // Alice's late page (joined to hive-20) must not land for Bob.
  await act(async () => { resolveOldPage([community('hive-20', true)]); await Promise.resolve(); });
  expect(container.result.communities.map(c => c.name)).not.toContain('hive-20');
  expect(container.result.isJoined('hive-20')).toBe(false);
  jest.useRealTimers();
});

it('after a switch, membership is unknown (and join/leave refused) until the new account’s data loads', async () => {
  jest.useFakeTimers();
  let resolveBobSubs!: (rows: unknown) => void;
  mockCall.mockImplementation((_api: string, method: string, params: { observer?: string; account?: string }) => {
    if (method === 'list_all_subscriptions') {
      if (params.account === 'bob') return new Promise(r => { resolveBobSubs = r; });
      return Promise.resolve([]);
    }
    if (method !== 'list_communities') return Promise.reject(new Error(method));
    if (params.observer === 'alice') return Promise.resolve([community('hive-1')]);
    return Promise.reject(new Error('down'));
  });
  const container: { result: UseCommunitiesResult } = { result: null as unknown as UseCommunitiesResult };
  const TestComponent = ({ user }: { user: string }) => { container.result = useCommunities(user); return null; };
  let renderer!: ReactTestRenderer;
  act(() => { renderer = create(React.createElement(TestComponent, { user: 'alice' })); });
  mounted.push(renderer);
  await flush();
  expect(container.result.membershipKnown).toBe(true);

  // Bob has joined hive-1, but neither of his reads has answered yet.
  act(() => { renderer.update(React.createElement(TestComponent, { user: 'bob' })); });
  await act(async () => { jest.advanceTimersByTime(400); await Promise.resolve(); await Promise.resolve(); });
  expect(container.result.membershipKnown).toBe(false);
  expect(container.result.isJoined('hive-1')).toBe(false);
  await act(async () => { await container.result.toggleMembership({ name: 'hive-1', title: 'One' }); });
  expect(broadcastPostingJson).not.toHaveBeenCalled();

  await act(async () => { resolveBobSubs([['hive-1', 'One', 'member', '']]); await Promise.resolve(); });
  expect(container.result.membershipKnown).toBe(true);
  expect(container.result.isJoined('hive-1')).toBe(true);
  (broadcastPostingJson as jest.Mock).mockResolvedValue(undefined);
  await act(async () => { await container.result.toggleMembership({ name: 'hive-1', title: 'One' }); });
  expect(broadcastPostingJson).toHaveBeenCalledWith('bob', 'community', ['unsubscribe', { community: 'hive-1' }]);
  jest.useRealTimers();
});

it('keeps old results visible but reports a failed search', async () => {
  jest.useFakeTimers();
  let call = 0;
  mockCall.mockImplementation((_api: string, method: string) => {
    if (method !== 'list_communities') return Promise.resolve([]);
    return call++ === 0 ? Promise.resolve([community('hive-1')]) : Promise.reject(new Error('down'));
  });
  const hook = render(null);
  await act(async () => { await Promise.resolve(); });
  act(() => { hook.result.setQuery('photo'); });
  await act(async () => { jest.advanceTimersByTime(400); await Promise.resolve(); await Promise.resolve(); });
  expect(hook.result.communities.map(c => c.name)).toEqual(['hive-1']);
  expect(hook.result.error).toBe('Couldn’t search communities.');
  expect(hook.result.listQuery).toBe('');
});
