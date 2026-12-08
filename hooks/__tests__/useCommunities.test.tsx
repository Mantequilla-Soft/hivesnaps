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

function render(username: string | null) {
  const container: { result: UseCommunitiesResult; renderer: ReactTestRenderer } = {
    result: null as unknown as UseCommunitiesResult,
    renderer: null as unknown as ReactTestRenderer,
  };
  const TestComponent = () => { container.result = useCommunities(username); return null; };
  act(() => { container.renderer = create(React.createElement(TestComponent)); });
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
