const mockGetContent = jest.fn();
jest.mock('../../services/HiveClient', () => ({
  getClient: () => ({ database: { call: (...args: unknown[]) => mockGetContent(...args) } }),
}));
jest.mock('../../services/threadService', () => ({
  ...jest.requireActual('../../services/threadService'),
  fetchThread: jest.fn(),
}));
jest.mock('../../services/AvatarService', () => ({
  avatarService: {
    preloadAvatars: jest.fn().mockResolvedValue(undefined),
    getCachedAvatarUrl: jest.fn(() => ''),
    getAvatarUrl: jest.fn().mockResolvedValue({ url: '' }),
  },
}));

import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { fetchThread } from '../../services/threadService';
import { useConversationData } from '../useConversationData';

const mockFetchThread = fetchThread as jest.Mock;
const reply = (author: string, extra = {}) => ({
  author, permlink: 'p', parent_author: 'root', parent_permlink: 'p', body: author, created: '2026-12-12T00:00:00',
  children: 0, net_votes: 1, payout: 0, active_votes: [{ voter: 'me', rshares: 10 }], json_metadata: '{}', replies: [], ...extra,
});
let data: ReturnType<typeof useConversationData>;
let r: ReactTestRenderer;
function Probe({ user }: { user: string | null }) {
  data = useConversationData('root', 'p', user);
  return null;
}

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  mockGetContent.mockReset().mockResolvedValue({ author: 'root', permlink: 'p', body: 'snap', category: 'hive-1', active_votes: [] });
  mockFetchThread.mockReset().mockResolvedValue([
    reply('low', { replies: [reply('child', { category: 'hive-2' })] }),
    reply('high', { payout: 5 }),
  ]);
});
afterEach(async () => {
  await act(async () => r.unmount());
  jest.restoreAllMocks();
});

// The username arrives after the first render, as it does in the app.
const mount = async () => {
  await act(async () => { r = create(<Probe user={null} />); });
  await act(async () => { r.update(<Probe user='me' />); });
};

it('shows the thread by payout, with my votes and each community', async () => {
  await mount();
  expect(data.replies.map(x => x.author)).toEqual(['high', 'low']);
  expect(data.replies[0]).toMatchObject({ hasUpvoted: true, voteCount: 1, community: 'hive-1' });
  expect(data.replies[1].replies?.[0]).toMatchObject({ author: 'child', hasUpvoted: true, community: 'hive-2' });
});

it('shows the snap when its replies cannot be loaded', async () => {
  mockFetchThread.mockRejectedValue(new Error('down'));
  await mount();
  expect(data.snap?.body).toBe('snap');
  expect(data.replies).toEqual([]);
  expect(data.error).toBeNull();
});

it('keeps the replies on screen when a refresh or a live check fails', async () => {
  await mount();
  mockFetchThread.mockRejectedValue(new Error('down'));
  await act(async () => { await data.refreshConversation(); });
  expect(data.replies).toHaveLength(2);
  await act(async () => { expect(await data.checkForNewContent()).toBe(false); });
  expect(data.replies).toHaveLength(2);
});

it('picks up a new nested reply in a live check', async () => {
  await mount();
  await act(async () => { expect(await data.checkForNewContent()).toBe(false); });
  mockFetchThread.mockResolvedValue([reply('low', { replies: [reply('child'), reply('new')] }), reply('high', { payout: 5 })]);
  await act(async () => { expect(await data.checkForNewContent()).toBe(true); });
  expect(data.replies[1].replies?.map(x => x.author)).toEqual(['child', 'new']);
});
