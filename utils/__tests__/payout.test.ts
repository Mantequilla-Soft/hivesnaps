import { getPostPayout, parseHiveTime, PAYOUT_WINDOW_MS } from '../payout';

// Hive timestamps are UTC with no `Z`.
const CREATED = '2025-05-01T12:00:00';
const CREATED_MS = Date.UTC(2025, 4, 1, 12, 0, 0);

describe('getPostPayout', () => {
  it('bridge, paid out: uses `payout`, already author + curators', () => {
    // Real numbers from @hiveecuador's official introduction post (#345).
    expect(
      getPostPayout({
        payout: 76.622,
        pending_payout_value: '0.000 HBD',
        author_payout_value: '38.334 HBD',
        curator_payout_value: '38.288 HBD',
        created: CREATED,
      } as any)
    ).toBe(76.622);
  });

  it('bridge, pending: uses `payout` too', () => {
    expect(getPostPayout({ payout: 1.5, pending_payout_value: '1.500 HBD', created: CREATED }, CREATED_MS + 1000)).toBe(1.5);
  });

  it('condenser, paid out: author + curator shares', () => {
    const post = {
      pending_payout_value: '0.000 HBD',
      total_payout_value: '38.334 HBD',
      curator_payout_value: '38.288 HBD',
      created: CREATED,
    };
    expect(getPostPayout(post, CREATED_MS + 30 * 24 * 3600 * 1000)).toBeCloseTo(76.622, 3);
  });

  it('condenser, pending: the pending value', () => {
    const post = {
      pending_payout_value: '2.345 HBD',
      total_payout_value: '0.000 HBD',
      curator_payout_value: '0.000 HBD',
      created: CREATED,
    };
    expect(getPostPayout(post, CREATED_MS + 3600 * 1000)).toBe(2.345);
  });

  it('reads `created` as UTC, so the 7-day cutoff is the same in every timezone', () => {
    // Just past the window. Read as local time in a zone west of UTC, the
    // post would look several hours younger and still "pending" (0).
    const post = {
      pending_payout_value: '0.000 HBD',
      total_payout_value: '1.000 HBD',
      curator_payout_value: '1.000 HBD',
      created: CREATED,
    };
    const justPast = CREATED_MS + PAYOUT_WINDOW_MS + 60 * 1000;
    expect(getPostPayout(post, justPast)).toBe(2);
    expect(getPostPayout(post, justPast - 2 * 60 * 1000)).toBe(0);
    expect(parseHiveTime(CREATED)).toBe(CREATED_MS);
    // A timestamp that already has a zone is left alone.
    expect(parseHiveTime('2025-05-01T07:00:00-05:00')).toBe(CREATED_MS);
  });

  it('without a timestamp: pending if any, else the paid fields', () => {
    expect(getPostPayout({ pending_payout_value: '1.500 HBD', total_payout_value: '0.000 HBD' })).toBe(1.5);
    expect(getPostPayout({ pending_payout_value: '0.000 HBD', total_payout_value: '1.000 HBD', curator_payout_value: '0.500 HBD' })).toBe(1.5);
    expect(getPostPayout({})).toBe(0);
  });
});
