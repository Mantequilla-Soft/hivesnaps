/**
 * A post's or snap's dollar payout, pending or paid out, from whichever
 * Hive API it came from. Same rules as snapie.io's getPayoutValue
 * (lib/hive/client-functions.ts):
 *
 * - bridge (get_ranked_posts, get_account_posts, get_post) sends `payout`,
 *   a number that is already pending-or-paid and author + curators.
 * - condenser (get_content, get_content_replies, get_discussions_*) sends
 *   strings. Once the 7-day window closes, `pending_payout_value` drops to
 *   0 and the paid amount is `total_payout_value` (author share) plus
 *   `curator_payout_value` (curators' share).
 */

export interface PostPayoutFields {
  /** bridge: total payout in HBD, pending or paid. */
  payout?: number | string;
  pending_payout_value?: string;
  total_payout_value?: string;
  curator_payout_value?: string;
  /** Hive timestamp, UTC without a `Z` (e.g. "2025-05-01T12:00:00"). */
  created?: string;
}

/** Hive pays out 7 days after a post is created. */
export const PAYOUT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** "1.234 HBD" (or a number) → 1.234; anything unparsable → 0. */
export function parseHbd(value: string | number | undefined | null): number {
  if (value === undefined || value === null || value === '') return 0;
  const n = typeof value === 'number' ? value : parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Parse a Hive timestamp as UTC. Hive omits the `Z`, and `new Date()` would
 * otherwise read it as local time, off by the viewer's UTC offset.
 */
export function parseHiveTime(created: string | undefined): number | null {
  if (!created) return null;
  const iso = /[zZ]|[+-]\d\d:?\d\d$/.test(created) ? created : `${created}Z`;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/** Total $ payout: pending while the window is open, author + curators once paid. */
export function getPostPayout(post: PostPayoutFields, now: number = Date.now()): number {
  if (typeof post.payout === 'number' && Number.isFinite(post.payout)) return post.payout;

  const pending = parseHbd(post.pending_payout_value);
  const paid = parseHbd(post.total_payout_value) + parseHbd(post.curator_payout_value);
  const created = parseHiveTime(post.created);
  if (created !== null) return now - created >= PAYOUT_WINDOW_MS ? paid : pending;
  // No timestamp: pending is 0 after payout, so fall back to the paid fields.
  return pending > 0 ? pending : paid;
}
