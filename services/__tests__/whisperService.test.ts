jest.mock('../pointsAuthService', () => ({ getPointsAuthToken: jest.fn(), clearPointsAuthToken: jest.fn() }));

import { clearPointsAuthToken, getPointsAuthToken } from '../pointsAuthService';
import { resetWhisperToken, transcribe } from '../whisperService';

const mockFetch = jest.fn();
const realFetch = global.fetch;
const reply = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
const token = (name = 'tok_1') => reply(200, { token: name, expires_at: Date.now() / 1000 + 600 });
const auth = (call: number) => mockFetch.mock.calls[call][1].headers.Authorization;

beforeEach(() => {
  jest.clearAllMocks();
  mockFetch.mockReset();
  resetWhisperToken();
  (getPointsAuthToken as jest.Mock).mockResolvedValue('jwt');
  global.fetch = mockFetch as unknown as typeof fetch;
});
afterAll(() => { global.fetch = realFetch; });

it('gets a token with the Snapie session, sends the audio, and reuses the token', async () => {
  mockFetch.mockResolvedValueOnce(token()).mockResolvedValue(reply(200, { text: ' Hello. ' }));
  expect(await transcribe('alice', 'file:///a.m4a')).toBe('Hello.');
  expect(mockFetch.mock.calls[0][0]).toBe('https://snapie.io/api/whisper-token');
  expect(auth(0)).toBe('Bearer jwt');
  expect(mockFetch.mock.calls[1][0]).toBe('https://whisper.3speak.tv/v1/audio/transcriptions');
  expect(auth(1)).toBe('Bearer tok_1');
  await transcribe('alice', 'file:///b.m4a');
  expect(mockFetch).toHaveBeenCalledTimes(3);
});

it('never uses one account\'s token for another', async () => {
  mockFetch
    .mockResolvedValueOnce(token('tok_a')).mockResolvedValueOnce(reply(200, { text: 'a' }))
    .mockResolvedValueOnce(token('tok_b')).mockResolvedValueOnce(reply(200, { text: 'b' }));
  await transcribe('alice', 'file:///a.m4a');
  await transcribe('bob', 'file:///b.m4a');
  expect(auth(3)).toBe('Bearer tok_b');
});

it('signs in again once when the saved session is rejected', async () => {
  mockFetch.mockResolvedValueOnce(reply(401, {})).mockResolvedValueOnce(token()).mockResolvedValueOnce(reply(200, { text: 'ok' }));
  expect(await transcribe('alice', 'file:///a.m4a')).toBe('ok');
  expect(clearPointsAuthToken).toHaveBeenCalledTimes(1);

  resetWhisperToken();
  mockFetch.mockResolvedValue(reply(401, { error: 'Nope.' }));
  await expect(transcribe('alice', 'file:///a.m4a')).rejects.toThrow('Nope.');
});

it('gets a new token when the service rejects the old one', async () => {
  mockFetch
    .mockResolvedValueOnce(token('old')).mockResolvedValueOnce(reply(401, {}))
    .mockResolvedValueOnce(token('new')).mockResolvedValueOnce(reply(200, { text: 'ok' }));
  expect(await transcribe('alice', 'file:///a.m4a')).toBe('ok');
  expect(auth(3)).toBe('Bearer new');
});

it('waits and retries when busy, then gives up', async () => {
  jest.useFakeTimers();
  mockFetch.mockResolvedValueOnce(token()).mockResolvedValue(reply(503, null));
  const result = expect(transcribe('alice', 'file:///a.m4a')).rejects.toThrow('busy');
  await jest.advanceTimersByTimeAsync(60_000);
  await result;
  expect(mockFetch).toHaveBeenCalledTimes(5);
  jest.useRealTimers();
});

it('explains other failures', async () => {
  mockFetch.mockResolvedValueOnce(reply(403, { error: 'Whisper is not available for this account.' }));
  await expect(transcribe('alice', 'file:///a.m4a')).rejects.toThrow('not available for this account');
  mockFetch.mockRejectedValueOnce(new TypeError('Network request failed'));
  await expect(transcribe('alice', 'file:///a.m4a')).rejects.toThrow('Check your connection');
  (getPointsAuthToken as jest.Mock).mockResolvedValue(null);
  await expect(transcribe('alice', 'file:///a.m4a')).rejects.toThrow("Couldn't sign in");
});
