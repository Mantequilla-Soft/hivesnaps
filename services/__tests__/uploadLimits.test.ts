jest.mock('../../app/config/env', () => ({ THREE_SPEAK_API_KEY: 'key', AUDIO_API_ENDPOINT: 'https://audio.3speak.tv' }));

import { checkUploadLimit, clearUploadQuotaCache, uploadLimitFromTusError, uploadLimitMessage } from '../uploadLimits';

const NEXT = '2099-11-21T14:32:00.000Z';
const when = new Date(NEXT).toLocaleString(undefined, {
  weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
});

const mockFetch = jest.fn();
const realFetch = global.fetch;
const open = { limit: 3, used: 0, remaining: 3, next_at: null };
const answer = (body: unknown) => mockFetch.mockResolvedValue({ ok: true, json: async () => body });

beforeEach(() => {
  clearUploadQuotaCache();
  mockFetch.mockReset();
  global.fetch = mockFetch as unknown as typeof fetch;
});
afterAll(() => { global.fetch = realFetch; });

describe('uploadLimitMessage', () => {
  it('explains a daily refusal with the next slot in local time', () => {
    const body = { code: 'daily_upload_limit', kind: 'short', limit: 3, used: 3, next_at: NEXT, message: 'server text' };
    expect(uploadLimitMessage(429, JSON.stringify(body))).toBe(
      `Free 3Speak accounts can upload 3 shorts per 24 hours. You can upload the next one on ${when}. 3Speak Pro removes this limit.`
    );
    expect(uploadLimitMessage(429, JSON.stringify({ ...body, kind: 'video', limit: 1 }))).toContain('1 video per 24 hours');
    expect(uploadLimitMessage(429, JSON.stringify({ code: 'daily_audio_limit', limit: 2 }))).toBe(
      'Free 3Speak accounts can upload 2 audio files per 24 hours. 3Speak Pro removes this limit.'
    );
  });

  it("uses the server's words for audio that is too long, or when the limit is missing", () => {
    expect(uploadLimitMessage(413, '{"code":"audio_too_long","message":"Too long."}')).toBe('Too long.');
    expect(uploadLimitMessage(429, '{"code":"daily_upload_limit","message":"Full."}')).toBe('Full.');
    expect(uploadLimitMessage(429, '{"code":"daily_upload_limit"}')).toContain('Upload limit reached');
  });

  it.each([
    [429, '{"error":"Too many requests"}'],
    [429, 'not json'],
    [413, 'null'],
    [500, '{"code":"daily_upload_limit","limit":1}'],
  ])('is null for other responses (%s %s)', (status, body) => {
    expect(uploadLimitMessage(status, body)).toBeNull();
  });

  it('reads a tus error, and ignores one without a response', () => {
    const error = { originalResponse: { getStatus: () => 429, getBody: () => '{"code":"daily_upload_limit","kind":"video","limit":1}' } };
    expect(uploadLimitFromTusError(error)).toContain('1 video per 24 hours');
    expect(uploadLimitFromTusError(new Error('offline'))).toBeNull();
    expect(uploadLimitFromTusError({ originalResponse: null })).toBeNull();
  });
});

describe('checkUploadLimit', () => {
  it('blocks only the kind that is used up', async () => {
    answer({ enabled: true, exempt: false, video: { limit: 1, used: 1, remaining: 0, next_at: NEXT }, short: open });
    expect(await checkUploadLimit('free', 'video')).toContain(`next one on ${when}`);
    expect(await checkUploadLimit('free', 'short')).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1); // one read for both
  });

  it('reads the audio quota for the right account', async () => {
    answer({ enabled: true, exempt: false, audio: { limit: 2, used: 2, remaining: 0, next_at: NEXT } });
    expect(await checkUploadLimit('free', 'audio')).toContain('2 audio files');
    expect(mockFetch).toHaveBeenCalledWith(
      'https://audio.3speak.tv/api/audio/quota',
      expect.objectContaining({ headers: { 'X-API-Key': 'key', 'X-User': 'free' } })
    );
  });

  it.each([
    ['the account is exempt', { enabled: true, exempt: true, video: { limit: null, remaining: null, next_at: null } }],
    ['limits are off', { enabled: false, exempt: false, video: { limit: 1, remaining: 0, next_at: NEXT } }],
    ['a slot has freed up since', { enabled: true, exempt: false, video: { limit: 1, remaining: 0, next_at: '2020-01-01T00:00:00Z' } }],
    ['the answer is unexpected', { hello: 1 }],
  ])('allows the upload when %s', async (_name, body) => {
    answer(body);
    expect(await checkUploadLimit('someone', 'video')).toBeNull();
  });

  it('allows the upload when the quota cannot be read, or nobody is signed in', async () => {
    mockFetch.mockRejectedValueOnce(new Error('offline'));
    expect(await checkUploadLimit('a', 'video')).toBeNull();
    mockFetch.mockResolvedValueOnce({ ok: false, status: 404 });
    expect(await checkUploadLimit('b', 'video')).toBeNull();
    expect(await checkUploadLimit(null, 'video')).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('asks again after an upload clears the cache', async () => {
    answer({ enabled: true, exempt: false, video: open, short: open });
    await checkUploadLimit('free', 'short');
    clearUploadQuotaCache();
    answer({ enabled: true, exempt: false, video: open, short: { ...open, remaining: 0, next_at: NEXT } });
    expect(await checkUploadLimit('free', 'short')).toContain('3 shorts');
  });
});
