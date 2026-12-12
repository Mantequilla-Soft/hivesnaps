const mockBridge = jest.fn();
const mockCondenser = jest.fn();
jest.mock('../HiveClient', () => ({
  getClient: () => ({
    call: (...args: unknown[]) => mockBridge(...args),
    database: { call: (...args: unknown[]) => mockCondenser(...args) },
  }),
}));

import { fetchThread, threadAuthors } from '../threadService';

/** A post as bridge.get_discussion sends it. */
const post = (author: string, replies: string[] = [], extra = {}) => ({
  author, permlink: 'p', parent_author: 'x', parent_permlink: 'p', body: `by ${author}`,
  created: '2026-12-12T00:00:00', category: 'hive-1', depth: 1, children: replies.length,
  payout: 1.5, active_votes: [], json_metadata: { app: 'snapie' }, replies, ...extra,
});

/** The same small thread over condenser: root > a > b, root > c. */
const condenser = async (method: string, [author]: string[]) => {
  if (method === 'get_content') {
    return { author, permlink: 'p', body: `full ${author}`, children: 0, net_votes: 2, pending_payout_value: '0.500 HBD', active_votes: [], json_metadata: '{}' };
  }
  return ({ root: ['a', 'c'], a: ['b'] }[author] ?? []).map(name => ({ author: name, permlink: 'p', body: 'short' }));
};

beforeEach(() => {
  mockBridge.mockReset();
  mockCondenser.mockReset().mockImplementation(condenser);
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it('nests a whole thread from one request', async () => {
  mockBridge.mockResolvedValue({
    'root/p': post('root', ['a/p', 'c/p']),
    'a/p': post('a', ['b/p'], {
      active_votes: [{ voter: 'v1', rshares: 5 }, { voter: 'v2', rshares: 9 }, { voter: 'v3', rshares: -1 }],
    }),
    'b/p': post('b'),
    'c/p': post('c'),
  });
  const thread = await fetchThread('root', 'p');
  expect(mockBridge).toHaveBeenCalledWith('bridge', 'get_discussion', { author: 'root', permlink: 'p' });
  expect(mockBridge).toHaveBeenCalledTimes(1);
  expect(mockCondenser).not.toHaveBeenCalled();
  expect(thread.map(r => r.author)).toEqual(['a', 'c']);
  expect(thread[0].replies.map(r => r.author)).toEqual(['b']);
  // Fields bridge leaves out or sends in another format.
  expect(thread[0]).toMatchObject({ net_votes: 1, payout: 1.5, json_metadata: '{"app":"snapie"}' });
  expect(threadAuthors(thread).sort()).toEqual(['a', 'b', 'c']);
});

it('skips missing posts and survives a loop', async () => {
  mockBridge.mockResolvedValue({ 'root/p': post('root', ['gone/p', 'a/p']), 'a/p': post('a', ['root/p', 'a/p']) });
  const thread = await fetchThread('root', 'p');
  expect(thread.map(r => r.author)).toEqual(['a']);
  expect(thread[0].replies).toEqual([]);
});

it('returns an empty thread without falling back', async () => {
  mockBridge.mockResolvedValue({ 'root/p': post('root') });
  expect(await fetchThread('root', 'p')).toEqual([]);
  expect(mockCondenser).not.toHaveBeenCalled();
});

it.each([
  ['fails', () => mockBridge.mockRejectedValue(new Error('down'))],
  ['answers without the post', () => mockBridge.mockResolvedValue({})],
  ['answers nothing', () => mockBridge.mockResolvedValue(null)],
])('loads reply by reply when the request %s', async (_name, setUp) => {
  setUp();
  const thread = await fetchThread('root', 'p');
  expect(thread.map(r => r.author)).toEqual(['a', 'c']);
  expect(thread[0]).toMatchObject({ body: 'full a', net_votes: 2, payout: 0.5 });
  expect(thread[0].replies.map(r => r.author)).toEqual(['b']);
});

it('stops waiting for a request that hangs', async () => {
  jest.useFakeTimers();
  mockBridge.mockReturnValue(new Promise(() => {}));
  const result = fetchThread('root', 'p');
  await jest.advanceTimersByTimeAsync(10_000);
  expect(await result).toHaveLength(2);
  jest.useRealTimers();
});

it('throws when both ways fail, but not when only one branch does', async () => {
  mockBridge.mockRejectedValue(new Error('down'));
  mockCondenser.mockImplementation(async (method: string, params: string[]) => {
    if (method === 'get_content_replies' && params[0] === 'a') throw new Error('flaky');
    return condenser(method, params);
  });
  expect((await fetchThread('root', 'p')).map(r => [r.author, r.replies.length])).toEqual([['a', 0], ['c', 0]]);
  mockCondenser.mockRejectedValue(new Error('offline'));
  await expect(fetchThread('root', 'p')).rejects.toThrow('offline');
});
