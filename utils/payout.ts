/**
 * A post's or snap's dollar payout, pending or paid out, from whichever
 * Hive API it came from (snapie.io's getPayoutValue covers the same cases):
 *
 * - bridge (get_ranked_posts, get_account_posts, get_post) sends `payout`,
 *   a number that is already pending-or-paid and author + curators.
 * - condenser (get_content, get_content_replies, get_discussions_*) sends
 *   strings. While the 7-day window is open `pending_payout_value` holds the
 *   estimate and the paid fields are 0; at payout it drops to 0 and the paid
 *   amount is `total_payout_value` (author share) plus `curator_payout_value`
 *   (curators' share). So "pending if any, else paid" needs no clock, unlike
 *   an age check, which a wrong device clock would throw off.
 */

export interface PostPayoutFields {
  /** bridge: total payout in HBD, pending or paid. */
  payout?: number;
  pending_payout_value?: string;
  total_payout_value?: string;
  curator_payout_value?: string;
  /** bridge: true once the post has paid out. */
  is_paidout?: boolean;
  /** condenser: when it pays out; "1969-12-31T23:59:59" once it has. */
  cashout_time?: string;
}

/** "1.234 HBD" (or a number) → 1.234; anything unparsable → 0. */
export function parseHbd(value: string | number | undefined | null): number {
  if (value === undefined || value === null || value === '') return 0;
  const n = typeof value === 'number' ? value : parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

/** Total $ payout: pending while the window is open, author + curators once paid. */
export function getPostPayout(post: PostPayoutFields): number {
  if (typeof post.payout === 'number' && Number.isFinite(post.payout)) return post.payout;
  const pending = parseHbd(post.pending_payout_value);
  if (pending > 0) return pending;
  return parseHbd(post.total_payout_value) + parseHbd(post.curator_payout_value);
}

/**
 * The post has paid out, so new votes no longer change its payout. Unknown
 * (no paid-out marker and nothing paid) counts as still open.
 */
export function isPaidOut(post: PostPayoutFields): boolean {
  if (typeof post.is_paidout === 'boolean') return post.is_paidout;
  if (post.cashout_time) return post.cashout_time.startsWith('1969');
  return parseHbd(post.pending_payout_value) === 0 &&
    parseHbd(post.total_payout_value) + parseHbd(post.curator_payout_value) > 0;
}

/**
 * Optimistic payout fields after the viewer votes `voteValue` ($): added to
 * an open post's payout; a paid-out post keeps what it paid, and its
 * pending_payout_value (0 by then) is left alone.
 */
export function payoutAfterVote(
  post: PostPayoutFields,
  voteValue: number
): { payout: number; pending_payout_value?: string } {
  if (isPaidOut(post)) return { payout: getPostPayout(post) };
  const payout = getPostPayout(post) + (Number.isFinite(voteValue) ? voteValue : 0);
  return { payout, pending_payout_value: `${payout.toFixed(3)} HBD` };
}
