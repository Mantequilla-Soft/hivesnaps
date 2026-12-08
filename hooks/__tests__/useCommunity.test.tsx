jest.mock('../../services/HiveClient', () => ({ getClient: jest.fn() }));
jest.mock('../../services/HiveFollowService', () => ({ broadcastPostingJson: jest.fn() }));

import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { useCommunity, UseCommunityResult } from '../useCommunity';
import { getClient } from '../../services/HiveClient';
import { broadcastPostingJson } from '../../services/HiveFollowService';
import { setCommunitySubscription } from '../../services/communityService';

const mockCall = jest.fn();
(getClient as jest.Mock).mockReturnValue({ call: mockCall });

const raw = (subscribed: boolean, subscribers = 10, about = 'about') => ({
  name: 'hive-1',
  title: 'One',
  about,
  subscribers,
  context: { subscribed, role: subscribed ? 'member' : 'guest' },
});

const mounted: ReactTestRenderer[] = [];
afterEach(() => act(() => { mounted.splice(0).forEach(r => r.unmount()); }));

function render(name: string | undefined, username: string | null) {
  const c: { result: UseCommunityResult } = { result: null as unknown as UseCommunityResult };
  const T = () => { c.result = useCommunity(name, username); return null; };
  act(() => { mounted.push(create(React.createElement(T))); });
  return c;
}
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

beforeEach(() => {
  jest.clearAllMocks();
  (broadcastPostingJson as jest.Mock).mockResolvedValue(undefined);
});

it('loads the community with the viewer as observer', async () => {
  mockCall.mockResolvedValueOnce(raw(false));
  const hook = render('hive-1', 'me');
  await flush();
  expect(mockCall).toHaveBeenCalledWith('bridge', 'get_community', { name: 'hive-1', observer: 'me' });
  expect(hook.result.community).toMatchObject({ name: 'hive-1', subscribed: false });
  expect(hook.result.loading).toBe(false);
});

it('rejects a malformed name without calling the API', async () => {
  const hook = render('not-a-community', 'me');
  await flush();
  expect(mockCall).not.toHaveBeenCalled();
  expect(hook.result.valid).toBe(false);
  expect(hook.result.error).toMatch(/isn’t valid/);
});

it('a fetch that started before a join does not undo it', async () => {
  mockCall.mockResolvedValueOnce(raw(false, 10));
  const hook = render('hive-1', 'me');
  await flush();

  let resolveStale!: (v: unknown) => void;
  mockCall.mockImplementationOnce(() => new Promise(r => { resolveStale = r; }));
  let reloading!: Promise<void>;
  act(() => { reloading = hook.result.reload(); });
  await act(async () => { await hook.result.toggleJoin(); });
  expect(broadcastPostingJson).toHaveBeenCalledWith('me', 'community', ['subscribe', { community: 'hive-1' }]);
  expect(hook.result.community).toMatchObject({ subscribed: true, subscribers: 11 });

  // Stale snapshot (not subscribed) arrives with fresh other fields.
  await act(async () => { resolveStale(raw(false, 10, 'new about')); await reloading; });
  expect(hook.result.community).toMatchObject({ subscribed: true, subscribers: 11, about: 'new about' });
  // So the next press leaves rather than joining again.
  await act(async () => { await hook.result.toggleJoin(); });
  expect(broadcastPostingJson).toHaveBeenLastCalledWith('me', 'community', ['unsubscribe', { community: 'hive-1' }]);
});

it('an ordinary refresh with no membership change takes the new data', async () => {
  mockCall.mockResolvedValueOnce(raw(false, 10));
  const hook = render('hive-1', 'me');
  await flush();
  mockCall.mockResolvedValueOnce(raw(true, 12));
  await act(async () => { await hook.result.reload(); });
  expect(hook.result.community).toMatchObject({ subscribed: true, subscribers: 12 });
});

it('a failed join leaves membership alone and rethrows', async () => {
  mockCall.mockResolvedValueOnce(raw(false));
  (broadcastPostingJson as jest.Mock).mockRejectedValueOnce(new Error('No posting key'));
  const hook = render('hive-1', 'me');
  await flush();
  await act(async () => { await expect(hook.result.toggleJoin()).rejects.toThrow('No posting key'); });
  expect(hook.result.community?.subscribed).toBe(false);
  expect(hook.result.joinPending).toBe(false);
});

it('a join that lands during the first load is applied to that load', async () => {
  // Joined from the list while the join was pending, then opened the page.
  let resolveFirst!: (v: unknown) => void;
  mockCall.mockImplementationOnce(() => new Promise(r => { resolveFirst = r; }));
  const hook = render('hive-1', 'me');
  expect(hook.result.community).toBeNull();

  await act(async () => { await setCommunitySubscription('me', { name: 'hive-1', title: 'One' }, true); });

  // The first read started before the join and still says not subscribed.
  await act(async () => { resolveFirst(raw(false, 10)); await Promise.resolve(); await Promise.resolve(); });
  expect(hook.result.community).toMatchObject({ subscribed: true, subscribers: 11 });
  await act(async () => { await hook.result.toggleJoin(); });
  expect(broadcastPostingJson).toHaveBeenLastCalledWith('me', 'community', ['unsubscribe', { community: 'hive-1' }]);
});

it('switching accounts hides the old account’s membership until the new one loads', async () => {
  mockCall.mockResolvedValueOnce(raw(true));
  const c: { result: UseCommunityResult } = { result: null as unknown as UseCommunityResult };
  const T = ({ user }: { user: string }) => { c.result = useCommunity('hive-1', user); return null; };
  let r!: ReactTestRenderer;
  act(() => { r = create(React.createElement(T, { user: 'alice' })); });
  mounted.push(r);
  await flush();
  expect(c.result.community).toMatchObject({ subscribed: true });

  let resolveBob!: (v: unknown) => void;
  mockCall.mockImplementationOnce(() => new Promise(res => { resolveBob = res; }));
  act(() => { r.update(React.createElement(T, { user: 'bob' })); });
  expect(c.result.community).toBeNull();
  await act(async () => { await c.result.toggleJoin(); });
  expect(broadcastPostingJson).not.toHaveBeenCalled();
  await act(async () => { resolveBob(raw(false)); await Promise.resolve(); await Promise.resolve(); });
  expect(c.result.community).toMatchObject({ subscribed: false });
});
