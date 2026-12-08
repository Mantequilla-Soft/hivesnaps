jest.mock('../../services/HiveClient', () => ({ getClient: jest.fn() }));
jest.mock('../../services/AvatarService', () => ({ avatarService: { getAvatarUrl: jest.fn(async () => ({ url: 'a' })) } }));
jest.mock('@ecency/render-helper', () => ({ catchPostImage: jest.fn(() => null) }));
jest.mock('../../services/HiveMuteService', () => ({ fetchMutedList: jest.fn() }));
jest.mock('../../services/contentFilter', () => ({ contentFilterStore: {} }));
const mockIsFilteredOut = jest.fn((_post: unknown) => false);
jest.mock('@snapie/content-filter/react', () => ({ useContentFilter: () => ({ filter: mockIsFilteredOut }) }));

import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';
import { useCommunityFeed, UseCommunityFeedResult } from '../useCommunityFeed';
import { getClient } from '../../services/HiveClient';
import { fetchMutedList } from '../../services/HiveMuteService';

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

it('applies content filters, and skips the mute fetch when signed out', async () => {
  mockCall.mockResolvedValueOnce([post('alice', 'a'), post('bob', 'b')]);
  mockIsFilteredOut.mockImplementation((p: any) => p.author === 'bob');
  const hook = render(null);
  await flush();
  expect(fetchMutedList).not.toHaveBeenCalled();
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
