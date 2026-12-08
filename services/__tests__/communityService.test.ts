jest.mock('../HiveClient', () => ({ getClient: jest.fn() }));
jest.mock('../HiveFollowService', () => ({ broadcastPostingJson: jest.fn() }));

import {
  applyEditsToCommunities,
  applyEditsToJoined,
  fetchCommunities,
  fetchCommunity,
  fetchSubscriptions,
  formatMemberCount,
  isCommunityName,
  setCommunitySubscription,
  subscribeMembershipChanges,
} from '../communityService';
import { getClient } from '../HiveClient';
import { broadcastPostingJson } from '../HiveFollowService';

const mockCall = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  (getClient as jest.Mock).mockReturnValue({ call: mockCall });
});

const raw = (name: string, extra: Record<string, unknown> = {}) => ({
  name,
  title: `T ${name}`,
  about: 'about',
  subscribers: 10,
  num_authors: 3,
  context: { subscribed: false, role: 'guest' },
  ...extra,
});

it('lists ranked communities with paging, search and observer, leaving NSFW ones out', async () => {
  mockCall.mockResolvedValueOnce([raw('hive-1'), raw('hive-2', { is_nsfw: true })]);
  const page = await fetchCommunities({ observer: 'me', query: ' photo ', last: 'hive-0', limit: 2 });
  expect(mockCall).toHaveBeenCalledWith('bridge', 'list_communities', {
    limit: 2,
    sort: 'rank',
    observer: 'me',
    last: 'hive-0',
    query: 'photo',
  });
  expect(page.communities.map(c => c.name)).toEqual(['hive-1']);
  // A full page (NSFW included) means there may be more.
  expect(page.hasMore).toBe(true);
  // The cursor is the last raw row, even though it was hidden.
  expect(page.cursor).toBe('hive-2');
});

it('skips pages of only NSFW communities so the list always grows or ends', async () => {
  mockCall
    .mockResolvedValueOnce([raw('hive-8', { is_nsfw: true }), raw('hive-9', { is_nsfw: true })])
    .mockResolvedValueOnce([raw('hive-10', { is_nsfw: true }), raw('hive-11')]);
  const page = await fetchCommunities({ limit: 2, last: 'hive-7' });
  expect(mockCall).toHaveBeenNthCalledWith(1, 'bridge', 'list_communities', { limit: 2, sort: 'rank', last: 'hive-7' });
  expect(mockCall).toHaveBeenNthCalledWith(2, 'bridge', 'list_communities', { limit: 2, sort: 'rank', last: 'hive-9' });
  expect(page.communities.map(c => c.name)).toEqual(['hive-11']);
  expect(page).toMatchObject({ hasMore: true, cursor: 'hive-11' });
});

it('stops skipping at the end of the list, or after a few hidden pages', async () => {
  mockCall.mockResolvedValueOnce([raw('hive-8', { is_nsfw: true })]);
  expect(await fetchCommunities({ limit: 2 })).toEqual({ communities: [], hasMore: false, cursor: 'hive-8' });

  mockCall.mockReset();
  let n = 0;
  mockCall.mockImplementation(async () => [raw(`hive-${++n}`, { is_nsfw: true }), raw(`hive-${++n}`, { is_nsfw: true })]);
  const page = await fetchCommunities({ limit: 2 });
  expect(mockCall).toHaveBeenCalledTimes(5);
  // Still pageable from where it stopped.
  expect(page).toEqual({ communities: [], hasMore: true, cursor: 'hive-10' });
});

it('re-applies newer join/leave edits onto fetched lists', () => {
  const joined = [{ name: 'hive-1', title: 'One', role: 'admin' }, { name: 'hive-2', title: 'Two', role: 'member' }];
  expect(
    applyEditsToJoined(joined, [
      { community: 'hive-2', title: 'Two', subscribed: false },
      { community: 'hive-3', title: 'Three', subscribed: true },
      { community: 'hive-1', title: 'One', subscribed: true }, // already joined: keeps its role
    ])
  ).toEqual([{ name: 'hive-1', title: 'One', role: 'admin' }, { name: 'hive-3', title: 'Three', role: 'member' }]);

  const list = [
    { name: 'hive-1', title: 'One', about: '', description: '', rules: '', subscribers: 5, numAuthors: 0, isNsfw: false, subscribed: false, role: 'guest' },
  ];
  expect(applyEditsToCommunities(list, [{ community: 'hive-1', title: 'One', subscribed: true }])[0]).toMatchObject({ subscribed: true, subscribers: 6 });
  // Same state: no double counting.
  expect(applyEditsToCommunities(list, [{ community: 'hive-1', title: 'One', subscribed: false }])[0]).toBe(list[0]);
});

it('sends no observer, last or query when not given', async () => {
  mockCall.mockResolvedValueOnce(null);
  const page = await fetchCommunities({ observer: null, query: '   ' });
  expect(mockCall).toHaveBeenCalledWith('bridge', 'list_communities', { limit: 20, sort: 'rank' });
  expect(page).toEqual({ communities: [], hasMore: false, cursor: null });
});

it('parses one community with the observer membership, falling back to the name for a blank title', async () => {
  mockCall.mockResolvedValueOnce(raw('hive-9', { title: ' ', flag_text: 'Be nice', context: { subscribed: true, role: 'admin' } }));
  const c = await fetchCommunity('hive-9', 'me');
  expect(mockCall).toHaveBeenCalledWith('bridge', 'get_community', { name: 'hive-9', observer: 'me' });
  expect(c).toMatchObject({ name: 'hive-9', title: 'hive-9', rules: 'Be nice', subscribed: true, role: 'admin', numAuthors: 3 });
  mockCall.mockResolvedValueOnce(null);
  expect(await fetchCommunity('hive-404')).toBeNull();
});

it('maps subscription rows and skips malformed ones', async () => {
  mockCall.mockResolvedValueOnce([['hive-1', 'One', 'admin', ''], ['not-a-community', 'x', 'member'], 'junk', ['hive-2', '', 'member', '']]);
  expect(await fetchSubscriptions('me')).toEqual([
    { name: 'hive-1', title: 'One', role: 'admin' },
    { name: 'hive-2', title: 'hive-2', role: 'member' },
  ]);
  expect(mockCall).toHaveBeenCalledWith('bridge', 'list_all_subscriptions', { account: 'me' });
});

it('joins and leaves with a `community` custom_json, then notifies listeners', async () => {
  const listener = jest.fn();
  const unsubscribe = subscribeMembershipChanges(listener);
  await setCommunitySubscription('me', { name: 'hive-1', title: 'One' }, true);
  expect(broadcastPostingJson).toHaveBeenCalledWith('me', 'community', ['subscribe', { community: 'hive-1' }]);
  expect(listener).toHaveBeenCalledWith({ account: 'me', community: 'hive-1', title: 'One', subscribed: true });

  await setCommunitySubscription('me', { name: 'hive-1', title: 'One' }, false);
  expect(broadcastPostingJson).toHaveBeenLastCalledWith('me', 'community', ['unsubscribe', { community: 'hive-1' }]);
  unsubscribe();
});

it('does not notify listeners when the broadcast fails', async () => {
  (broadcastPostingJson as jest.Mock).mockRejectedValueOnce(new Error('no key'));
  const listener = jest.fn();
  const unsubscribe = subscribeMembershipChanges(listener);
  await expect(setCommunitySubscription('me', { name: 'hive-1', title: 'One' }, true)).rejects.toThrow('no key');
  expect(listener).not.toHaveBeenCalled();
  unsubscribe();
});

it('formats member counts and recognises community names', () => {
  expect(formatMemberCount(171)).toBe('171');
  expect(formatMemberCount(13625)).toBe('13.6k');
  expect(formatMemberCount(2000)).toBe('2k');
  expect(formatMemberCount(1_250_000)).toBe('1.3M');
  expect(isCommunityName('hive-178315')).toBe(true);
  expect(isCommunityName('photography')).toBe(false);
  expect(isCommunityName(undefined)).toBe(false);
});
