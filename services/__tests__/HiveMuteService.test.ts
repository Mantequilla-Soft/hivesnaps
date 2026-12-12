/**
 * Tests for HiveMuteService — unions community-muted
 * (bridge.list_community_roles) and personally-muted (bridge.get_follow_list)
 * accounts directly from Hive's own bridge API, with a 24h cache that falls
 * back to stale data instead of an empty set when a refetch fails.
 */

jest.mock('../HiveClient', () => ({
  getClient: jest.fn(),
}));

import { fetchMutedList, clearMutedListCache, didLastMutedListFetchFail } from '../HiveMuteService';
import { getClient } from '../HiveClient';

const mockCall = jest.fn();
(getClient as jest.Mock).mockReturnValue({ call: mockCall });

// The shared blacklists from the 3Speak checker; empty unless a test fills them.
const mockFetch = jest.fn();
const realFetch = global.fetch;
const okList = (names: unknown) => ({ ok: true, json: async () => ({ names }) });
beforeEach(() => {
  mockFetch.mockReset().mockResolvedValue(okList([]));
  global.fetch = mockFetch as unknown as typeof fetch;
});
afterAll(() => {
  global.fetch = realFetch;
});

describe('fetchMutedList', () => {
  beforeEach(() => {
    mockCall.mockReset();
    clearMutedListCache('alice');
  });

  it('gives a signed-out viewer the community mutes, without a personal lookup', async () => {
    mockCall.mockResolvedValue([['Bob', 'muted']]);
    const result = await fetchMutedList('');
    expect(Array.from(result)).toEqual(['bob']);
    expect(mockCall).toHaveBeenCalledTimes(1);
    expect(mockCall.mock.calls[0][1]).toBe('list_community_roles');
  });

  it('unions community-muted and personally-muted accounts, lowercased and deduped', async () => {
    mockCall.mockImplementation(async (_api: string, method: string) => {
      if (method === 'list_community_roles') {
        return [
          ['Bob', 'muted'],
          ['carol', 'mod'],
        ];
      }
      if (method === 'get_follow_list') {
        return [{ name: 'BOB' }, { name: 'dave' }];
      }
      return [];
    });

    const result = await fetchMutedList('alice');
    expect(Array.from(result).sort()).toEqual(['bob', 'dave']);
  });

  it('serves cached data on a subsequent call within the TTL without refetching', async () => {
    mockCall.mockResolvedValue([]);
    await fetchMutedList('alice');
    expect(mockCall).toHaveBeenCalledTimes(2); // community + personal

    await fetchMutedList('alice');
    expect(mockCall).toHaveBeenCalledTimes(2); // still 2 — served from cache
  });

  it('falls back to stale cached data instead of an empty set when a refetch fails', async () => {
    const nowSpy = jest.spyOn(Date, 'now');
    nowSpy.mockReturnValue(1_000_000);

    mockCall.mockImplementation(async (_api: string, method: string) => {
      if (method === 'list_community_roles') return [['bob', 'muted']];
      return [];
    });
    const first = await fetchMutedList('alice');
    expect(Array.from(first)).toEqual(['bob']);

    // Advance past the 24h cache TTL and make the refetch fail.
    nowSpy.mockReturnValue(1_000_000 + 25 * 60 * 60 * 1000);
    mockCall.mockRejectedValue(new Error('network down'));

    const second = await fetchMutedList('alice');
    expect(Array.from(second)).toEqual(['bob']);

    nowSpy.mockRestore();
  });

  it('keeps the known mutes when one source fails, and retries instead of caching', async () => {
    const nowSpy = jest.spyOn(Date, 'now');
    nowSpy.mockReturnValue(1_000_000);
    mockCall.mockImplementation(async (_api: string, method: string) =>
      method === 'list_community_roles' ? [['bob', 'muted']] : [{ name: 'dave' }]
    );
    await fetchMutedList('alice');

    // Cache expired; the personal list fails, the community list answers.
    nowSpy.mockReturnValue(1_000_000 + 25 * 60 * 60 * 1000);
    mockCall.mockImplementation(async (_api: string, method: string) => {
      if (method === 'get_follow_list') throw new Error('down');
      return [['erin', 'muted']];
    });
    const partial = await fetchMutedList('alice');
    expect(Array.from(partial).sort()).toEqual(['bob', 'dave', 'erin']);
    expect(didLastMutedListFetchFail('alice')).toBe(true);

    // Not cached as fresh: the next call asks the network again.
    mockCall.mockClear();
    await fetchMutedList('alice');
    expect(mockCall).toHaveBeenCalled();
    nowSpy.mockRestore();
  });

  it('keeps what a half-failed load found when the next load fails completely', async () => {
    mockCall.mockImplementation(async (_api: string, method: string) => {
      if (method === 'get_follow_list') throw new Error('down');
      return [['erin', 'muted']];
    });
    expect((await fetchMutedList('first-timer')).has('erin')).toBe(true);

    mockCall.mockRejectedValue(new Error('offline'));
    expect((await fetchMutedList('first-timer')).has('erin')).toBe(true);

    // A full load still replaces it, so an unmute takes effect.
    mockCall.mockResolvedValue([]);
    expect((await fetchMutedList('first-timer')).size).toBe(0);
  });

  it('never throws, even when every bridge call rejects and nothing is cached', async () => {
    mockCall.mockRejectedValue(new Error('offline'));
    const result = await fetchMutedList('brand-new-user');
    expect(result.size).toBe(0);
  });
});

describe('clearMutedListCache', () => {
  beforeEach(() => {
    mockCall.mockReset();
    clearMutedListCache('alice');
  });

  it('forces the next fetchMutedList call to hit the network again', async () => {
    mockCall.mockResolvedValue([]);
    await fetchMutedList('alice');
    expect(mockCall).toHaveBeenCalledTimes(2);

    await fetchMutedList('alice');
    expect(mockCall).toHaveBeenCalledTimes(2); // cached

    clearMutedListCache('alice');
    await fetchMutedList('alice');
    expect(mockCall).toHaveBeenCalledTimes(4); // refetched
  });
});

it('refetches instead of returning a list that predates a mute', async () => {
  let resolveOld: (v: unknown) => void = () => {};
  mockCall.mockImplementation((_api: string, method: string) =>
    method === 'get_follow_list' ? new Promise(res => { resolveOld = res; }) : Promise.resolve([])
  );
  const pending = fetchMutedList('racer');
  mockCall.mockImplementation(async (_api: string, method: string) =>
    method === 'get_follow_list' ? [{ name: 'newly-muted' }] : []
  );
  clearMutedListCache('racer');
  resolveOld([]);
  expect((await pending).has('newly-muted')).toBe(true);
  expect((await fetchMutedList('racer')).has('newly-muted')).toBe(true);
});

it('keeps the known mutes when the refetch after a mute fails', async () => {
  mockCall.mockImplementation(async (_api: string, method: string) =>
    method === 'list_community_roles' ? [['bob', 'muted']] : []
  );
  await fetchMutedList('keeper');
  clearMutedListCache('keeper');
  mockCall.mockRejectedValue(new Error('down'));
  expect((await fetchMutedList('keeper')).has('bob')).toBe(true);
});

describe('shared blacklists', () => {
  // The service caches these per URL for every viewer, so start each test fresh.
  let service: typeof import('../HiveMuteService');
  beforeEach(() => {
    jest.resetModules();
    (require('../HiveClient').getClient as jest.Mock).mockReturnValue({ call: mockCall });
    service = require('../HiveMuteService');
    mockCall.mockReset().mockImplementation(async (_api: string, method: string) =>
      method === 'list_community_roles' ? [['bob', 'muted']] : [{ name: 'dave' }]
    );
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  const serve = (hiveio: unknown, threespeak: unknown) =>
    mockFetch.mockImplementation(async (url: string) => {
      const entry = url.endsWith('/hive-blacklist') ? hiveio : threespeak;
      if (entry instanceof Error) throw entry;
      return entry;
    });

  it('merges both lists, lowercased, for signed-in and signed-out viewers', async () => {
    serve(okList(['Hive.Notice']), okList(['ai-agent-hunter']));
    expect([...(await service.fetchMutedList('alice'))].sort()).toEqual(['ai-agent-hunter', 'bob', 'dave', 'hive.notice']);
    expect([...(await service.fetchMutedList(''))].sort()).toEqual(['ai-agent-hunter', 'bob', 'hive.notice']);
    expect(mockFetch).toHaveBeenCalledTimes(2); // shared between viewers
  });

  it.each([
    ['is unreachable', new Error('down')],
    ['answers an error', { ok: false, status: 502 }],
    ['answers something else', { ok: true, json: async () => ({ nope: 1 }) }],
  ])('keeps the other mutes and retries after 5 minutes when one %s', async (_name, broken) => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    serve(broken, okList(['ai-agent-hunter']));
    expect([...(await service.fetchMutedList('alice'))].sort()).toEqual(['ai-agent-hunter', 'bob', 'dave']);
    // Not a failed mute list: screens that only trust a good one still show posts.
    expect(service.didLastMutedListFetchFail('alice')).toBe(false);
    expect(service.mutedListExpiresAt('alice')).toBe(1_000_000 + 5 * 60 * 1000);

    serve(okList(['hive.notice']), okList(['ai-agent-hunter']));
    expect((await service.fetchMutedList('alice')).has('hive.notice')).toBe(false);
    now.mockReturnValue(1_000_000 + 5 * 60 * 1000 + 1);
    expect((await service.fetchMutedList('alice')).has('hive.notice')).toBe(true);
  });

  it('falls back to the last known blacklist during an outage', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    serve(okList(['hive.notice']), okList([]));
    await service.fetchMutedList('alice');
    now.mockReturnValue(1_000_000 + 25 * 60 * 60 * 1000);
    serve(new Error('down'), okList([]));
    expect((await service.fetchMutedList('alice')).has('hive.notice')).toBe(true);
  });

  it('still applies when every Hive call fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    serve(okList(['hive.notice']), okList([]));
    mockCall.mockRejectedValue(new Error('offline'));
    expect([...(await service.fetchMutedList('alice'))]).toEqual(['hive.notice']);
  });

  it('gives up on a response whose body stalls', async () => {
    jest.useFakeTimers();
    try {
      serve({ ok: true, json: () => new Promise(() => {}) }, okList(['ai-agent-hunter']));
      const pending = service.fetchMutedList('alice');
      await jest.advanceTimersByTimeAsync(5000);
      expect([...(await pending)].sort()).toEqual(['ai-agent-hunter', 'bob', 'dave']);
    } finally {
      jest.useRealTimers();
    }
  });
});
