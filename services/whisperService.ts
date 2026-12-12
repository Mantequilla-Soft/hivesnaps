/**
 * Speech-to-text through whisper.3speak.tv, like snapie-io's
 * `lib/whisper/client.ts`. snapie.io gives a signed-in Hive user a short-lived
 * token (its secret key never reaches the app) and the audio goes straight to
 * the service.
 */
import { clearPointsAuthToken, getPointsAuthToken } from './pointsAuthService';

const TOKEN_URL = 'https://snapie.io/api/whisper-token';
const TRANSCRIBE_URL = 'https://whisper.3speak.tv/v1/audio/transcriptions';
const TOKEN_TIMEOUT_MS = 20_000;
/** Covers upload, queue and processing. A 45 s piece normally takes 5–15 s. */
const TRANSCRIBE_TIMEOUT_MS = 90_000;
const MAX_ATTEMPTS = 4;
const RETRY_DELAY_MS = 3000;

/** Names and jargon the model should spell correctly. */
const VOCABULARY = 'Snapie, Hive, HBD, Hive Power, 3Speak, PeakD, Ecency, Keychain, upvote, reblog';

/** An error whose message can be shown to the user. */
export class WhisperError extends Error {}

let cached: { username: string; token: string; expiresAt: number } | null = null;

/** fetch and read the JSON body, with one timeout over both. */
async function request(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{ status: number; ok: boolean; body: any }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    return { status: res.status, ok: res.ok, body: await res.json().catch(() => null) };
  } catch {
    throw new WhisperError(
      controller.signal.aborted
        ? 'Dictation took too long. Please try again.'
        : "Couldn't reach the dictation service. Check your connection."
    );
  } finally {
    clearTimeout(timer);
  }
}

async function getToken(username: string): Promise<string> {
  if (cached?.username === username && cached.expiresAt - 30 > Date.now() / 1000) return cached.token;

  for (let attempt = 0; ; attempt++) {
    const session = await getPointsAuthToken();
    if (!session) throw new WhisperError("Couldn't sign in to the dictation service. Please try again.");
    const { status, ok, body } = await request(
      TOKEN_URL,
      { method: 'POST', headers: { Authorization: `Bearer ${session}` } },
      TOKEN_TIMEOUT_MS
    );
    if (ok && body?.token) {
      cached = { username, token: body.token, expiresAt: Number(body.expires_at) || 0 };
      return body.token;
    }
    // The saved Snapie session was rejected: sign in again, once.
    if (status === 401 && attempt === 0) {
      await clearPointsAuthToken();
      continue;
    }
    throw new WhisperError(typeof body?.error === 'string' ? body.error : "Couldn't start dictation.");
  }
}

/** Fetch a token while the user talks, so the upload doesn't wait for it. */
export function warmWhisperToken(username: string): void {
  getToken(username).catch(() => {});
}

/** The text spoken in an .m4a recording; '' when nothing was said. */
export async function transcribe(username: string, uri: string): Promise<string> {
  let tokenRetried = false;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const token = await getToken(username);
    const form = new FormData();
    form.append('file', { uri, type: 'audio/mp4', name: 'dictation.m4a' } as unknown as Blob);
    form.append('response_format', 'json');
    form.append('prompt', VOCABULARY);

    const { status, ok, body } = await request(
      TRANSCRIBE_URL,
      { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form },
      TRANSCRIBE_TIMEOUT_MS
    );
    if (ok) return typeof body?.text === 'string' ? body.text.trim() : '';
    if (status === 401 && !tokenRetried) {
      tokenRetried = true;
      cached = null;
      continue;
    }
    if (status === 429 || status === 503) {
      if (attempt < MAX_ATTEMPTS - 1) await new Promise(r => setTimeout(r, RETRY_DELAY_MS * (attempt + 1)));
      continue;
    }
    throw new WhisperError(body?.error?.message || `Dictation failed (error ${status}).`);
  }
  throw new WhisperError('Dictation is busy right now. Try again in a minute.');
}

/** Test hook: forget the cached token. */
export function resetWhisperToken(): void {
  cached = null;
}
