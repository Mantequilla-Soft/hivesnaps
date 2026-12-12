/** Muted accounts stay hidden while the list is stale or being reloaded (#346). */
jest.mock('../../services/HiveMuteService', () => ({
  fetchMutedList: jest.fn(),
  didLastMutedListFetchFail: jest.fn(() => false),
  mutedListExpiresAt: jest.fn(),
}));

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AppProvider, useFollowCacheManagement } from '../../store/context';
import { didLastMutedListFetchFail, fetchMutedList, mutedListExpiresAt } from '../../services/HiveMuteService';
import { useMutedAccounts } from '../useMutedAccounts';

const DAY = 24 * 60 * 60 * 1000;
const mockFetch = fetchMutedList as jest.Mock;
let now = 1_000_000;
let renderer: ReactTestRenderer;
let list: string[] | null;
let invalidate: (username: string) => void;
let rerender: () => void;

function Probe({ username }: { username: string | null }) {
  const [, bump] = React.useState(0);
  rerender = () => bump(n => n + 1);
  list = useMutedAccounts(username).mutedList;
  invalidate = useFollowCacheManagement().invalidateMutedCache;
  return null;
}

const mount = async (username: string | null = 'me') => {
  await act(async () => {
    renderer = create(<AppProvider><Probe username={username} /></AppProvider>);
  });
};

beforeEach(() => {
  now = 1_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  mockFetch.mockReset().mockResolvedValue(new Set(['bob']));
  (didLastMutedListFetchFail as jest.Mock).mockReturnValue(false);
  (mutedListExpiresAt as jest.Mock).mockImplementation(() => now + DAY);
});
afterEach(async () => {
  await act(async () => renderer.unmount());
  jest.restoreAllMocks();
});

it('keeps the old list after it expires, and loads the new one', async () => {
  await mount();
  expect(list).toEqual(['bob']);

  let resolve: (v: Set<string>) => void = () => {};
  mockFetch.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
  now += DAY + 1;
  await act(async () => rerender());
  expect(mockFetch).toHaveBeenCalledTimes(2);
  expect(list).toEqual(['bob']); // still hidden while reloading

  await act(async () => resolve(new Set(['bob', 'carol'])));
  expect(list).toEqual(['bob', 'carol']);
});

it('keeps the old list while reloading after a mute', async () => {
  await mount();
  let resolve: (v: Set<string>) => void = () => {};
  mockFetch.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
  await act(async () => invalidate('me'));
  expect(mockFetch).toHaveBeenCalledTimes(2);
  expect(list).toEqual(['bob']);
  await act(async () => resolve(new Set(['bob', 'dave'])));
  expect(list).toEqual(['bob', 'dave']);
});

it('retries a failed load after a minute, without looping', async () => {
  (didLastMutedListFetchFail as jest.Mock).mockReturnValue(true);
  await mount();
  await act(async () => rerender());
  expect(mockFetch).toHaveBeenCalledTimes(1);
  now += 60 * 1000 + 1;
  await act(async () => rerender());
  expect(mockFetch).toHaveBeenCalledTimes(2);
});

describe('on a screen nobody touches', () => {
  // Fake timers drive Date.now() here, instead of `now`.
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.useFakeTimers();
    (mutedListExpiresAt as jest.Mock).mockImplementation(() => Date.now() + 5 * 60 * 1000);
    mockFetch.mockResolvedValue(new Set(['bob']));
  });
  afterEach(() => jest.useRealTimers());
  const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

  it('reloads the list when it expires', async () => {
    await mount();
    mockFetch.mockResolvedValue(new Set(['bob', 'carol']));
    await wait(4 * 60 * 1000);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    await wait(60 * 1000 + 10);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(list).toEqual(['bob', 'carol']);
  });

  it('stops once the screen is gone', async () => {
    await mount();
    await act(async () => renderer.unmount());
    await wait(DAY);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

it('loads the signed-out list when there is no user', async () => {
  await mount(null);
  expect(mockFetch).toHaveBeenCalledWith('');
  expect(list).toEqual(['bob']);
});
