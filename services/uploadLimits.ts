/**
 * 3Speak's daily upload limits for free accounts (videos, shorts and audio
 * per rolling 24 hours; Pro accounts are exempt).
 *
 * Reads the quota so the app can say so before the user picks or records
 * anything, and turns a refused upload's response into a readable message.
 * Mirrors snapie-io's `@snapie/operations/limits`, which isn't on npm yet.
 */
import { AUDIO_API_ENDPOINT, THREE_SPEAK_API_KEY } from '../app/config/env';

export type UploadKind = 'video' | 'short' | 'audio';

const VIDEO_QUOTA_URL = 'https://embed.3speak.tv/uploads/quota';
const QUOTA_TIMEOUT_MS = 3000;
const QUOTA_MAX_AGE_MS = 60 * 1000;

const PRO_NOTE = '3Speak Pro removes this limit.';
const NOUNS: Record<UploadKind, [one: string, many: string]> = {
  video: ['video', 'videos'],
  short: ['short', 'shorts'],
  audio: ['audio file', 'audio files'],
};

interface KindQuota {
  /** null = unlimited. */
  limit: number | null;
  remaining: number | null;
  next_at: string | null;
}

/** "Fri, Nov 21, 2:32 PM" in the viewer's time zone, or null for a bad date. */
function formatNextSlot(nextAt: unknown): string | null {
  const date = new Date(typeof nextAt === 'string' ? nextAt : NaN);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function dailyLimitMessage(kind: UploadKind, limit: number, nextAt: unknown): string {
  const [one, many] = NOUNS[kind];
  const when = formatNextSlot(nextAt);
  const next = when ? ` You can upload the next one on ${when}.` : '';
  return `Free 3Speak accounts can upload ${limit} ${limit === 1 ? one : many} per 24 hours.${next} ${PRO_NOTE}`;
}

/**
 * The message for an upload 3Speak refused because of its limits, or null for
 * any other response. Refusals are told apart by the body's `code`: the audio
 * API also answers a plain 429 (no code) when called too often.
 */
export function uploadLimitMessage(status: number, bodyText: string): string | null {
  if (status !== 429 && status !== 413) return null;
  let body: Record<string, unknown> | null;
  try {
    body = JSON.parse(bodyText);
  } catch {
    return null;
  }
  const code = body?.code;
  if (code === 'daily_upload_limit' || code === 'daily_audio_limit') {
    const kind = code === 'daily_audio_limit' ? 'audio' : body?.kind === 'short' ? 'short' : 'video';
    if (typeof body?.limit === 'number' && body.limit > 0) return dailyLimitMessage(kind, body.limit, body.next_at);
  } else if (code !== 'audio_too_long') {
    return null;
  }
  // Too long, or a field we count on is missing: the server's own words.
  return typeof body?.message === 'string' && body.message ? body.message : `Upload limit reached. ${PRO_NOTE}`;
}

/** Same as `uploadLimitMessage`, for an error from tus-js-client. */
export function uploadLimitFromTusError(error: unknown): string | null {
  const res = (error as { originalResponse?: { getStatus(): number; getBody(): string } | null } | null)
    ?.originalResponse;
  return res ? uploadLimitMessage(res.getStatus(), res.getBody()) : null;
}

const quotaCache = new Map<string, { at: number; promise: Promise<Record<string, unknown> | null> }>();

/** One of 3Speak's quota responses, or null when it can't be read. */
async function fetchQuota(service: 'video' | 'audio', owner: string): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), QUOTA_TIMEOUT_MS);
  try {
    const res =
      service === 'audio'
        ? await fetch(`${AUDIO_API_ENDPOINT}/api/audio/quota`, {
            headers: { 'X-API-Key': THREE_SPEAK_API_KEY, 'X-User': owner },
            signal: controller.signal,
          })
        : await fetch(`${VIDEO_QUOTA_URL}?owner=${encodeURIComponent(owner)}`, {
            headers: { 'X-API-Key': THREE_SPEAK_API_KEY },
            signal: controller.signal,
          });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Why `owner` can't upload a `kind` right now, or null when they can.
 * An unknown quota (offline, server error) is also null: never block an
 * upload on it, the server has the final say. Reused for a minute, so call
 * it early to have the answer ready.
 */
export async function checkUploadLimit(owner: string | null, kind: UploadKind): Promise<string | null> {
  if (!owner || !THREE_SPEAK_API_KEY) return null;
  const service = kind === 'audio' ? 'audio' : 'video';
  const key = `${service}:${owner}`;
  let entry = quotaCache.get(key);
  if (!entry || Date.now() - entry.at >= QUOTA_MAX_AGE_MS) {
    entry = { at: Date.now(), promise: fetchQuota(service, owner) };
    quotaCache.set(key, entry);
  }
  const quota = await entry.promise;
  if (!quota || quota.enabled !== true || quota.exempt === true) return null;
  const slot = quota[kind] as KindQuota | undefined;
  if (!slot || slot.limit == null || slot.remaining !== 0) return null;
  // A slot has freed up since the quota was read.
  if (slot.next_at && Date.parse(slot.next_at) <= Date.now()) return null;
  return dailyLimitMessage(kind, slot.limit, slot.next_at);
}

/** Drops the cached quotas, after an upload that used one up. */
export function clearUploadQuotaCache(): void {
  quotaCache.clear();
}
