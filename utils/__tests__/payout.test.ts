import { getPostPayout, isPaidOut, payoutAfterVote } from '../payout';

describe('getPostPayout', () => {
  it('bridge, paid out: uses `payout`, already author + curators', () => {
    // Real numbers from @hiveecuador's official introduction post (#345).
    expect(
      getPostPayout({
        payout: 76.622,
        pending_payout_value: '0.000 HBD',
        curator_payout_value: '38.288 HBD',
        is_paidout: true,
      })
    ).toBe(76.622);
  });

  it('bridge, pending: uses `payout` too', () => {
    expect(getPostPayout({ payout: 1.5, pending_payout_value: '1.500 HBD' })).toBe(1.5);
  });

  it('condenser, paid out: author + curator shares', () => {
    expect(
      getPostPayout({
        pending_payout_value: '0.000 HBD',
        total_payout_value: '38.334 HBD',
        curator_payout_value: '38.288 HBD',
        cashout_time: '1969-12-31T23:59:59',
      })
    ).toBeCloseTo(76.622, 3);
  });

  it('condenser, pending: the pending value', () => {
    expect(
      getPostPayout({
        pending_payout_value: '2.345 HBD',
        total_payout_value: '0.000 HBD',
        curator_payout_value: '0.000 HBD',
      })
    ).toBe(2.345);
  });

  it('needs no clock: the same answer whatever the device time says', () => {
    // An age-based rule would flip these near day 7 on a phone whose clock
    // is off; the fields alone already say which value applies.
    const pending = { pending_payout_value: '1.000 HBD', total_payout_value: '0.000 HBD', curator_payout_value: '0.000 HBD' };
    const paid = { pending_payout_value: '0.000 HBD', total_payout_value: '1.000 HBD', curator_payout_value: '0.500 HBD' };
    const realNow = Date.now;
    for (const fakeNow of [0, realNow() + 30 * 24 * 3600 * 1000]) {
      Date.now = () => fakeNow;
      expect(getPostPayout(pending)).toBe(1);
      expect(getPostPayout(paid)).toBe(1.5);
    }
    Date.now = realNow;
  });

  it('nothing to go on: 0', () => {
    expect(getPostPayout({})).toBe(0);
    expect(getPostPayout({ pending_payout_value: 'garbage' })).toBe(0);
  });
});

describe('isPaidOut', () => {
  it('reads bridge is_paidout, then condenser cashout_time, then the amounts', () => {
    expect(isPaidOut({ is_paidout: true })).toBe(true);
    expect(isPaidOut({ is_paidout: false, total_payout_value: '1.000 HBD' })).toBe(false);
    expect(isPaidOut({ cashout_time: '1969-12-31T23:59:59' })).toBe(true);
    expect(isPaidOut({ cashout_time: '2026-12-10T12:00:00', pending_payout_value: '0.000 HBD' })).toBe(false);
    expect(isPaidOut({ pending_payout_value: '0.000 HBD', total_payout_value: '1.000 HBD' })).toBe(true);
    // A post with no votes yet: still open.
    expect(isPaidOut({ pending_payout_value: '0.000 HBD', total_payout_value: '0.000 HBD' })).toBe(false);
    expect(isPaidOut({})).toBe(false);
  });
});

describe('payoutAfterVote', () => {
  it('voting on a paid-out snap keeps what it paid (not just the vote’s value)', () => {
    // The raw condenser snap the feed passes to useUpvote.
    const paidOut = {
      pending_payout_value: '0.000 HBD',
      total_payout_value: '38.334 HBD',
      curator_payout_value: '38.288 HBD',
      cashout_time: '1969-12-31T23:59:59',
    };
    const after = payoutAfterVote(paidOut, 0.05);
    expect(after.payout).toBeCloseTo(76.622, 3);
    expect(after.pending_payout_value).toBeUndefined();
    // Spread onto the snap, the card still reads the right amount.
    expect(getPostPayout({ ...paidOut, ...after })).toBeCloseTo(76.622, 3);
  });

  it('an open post gains the vote’s value, in both fields', () => {
    const open = { pending_payout_value: '1.000 HBD', cashout_time: '2026-12-10T12:00:00' };
    expect(payoutAfterVote(open, 0.25)).toEqual({ payout: 1.25, pending_payout_value: '1.250 HBD' });
    // Already-mapped snap props carry `payout` instead.
    expect(payoutAfterVote({ payout: 2 }, 0.5).payout).toBe(2.5);
  });
});
