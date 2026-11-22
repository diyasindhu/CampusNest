import { CheckInError, checkInState, formatCountdown, isNoShow, validateCheckIn } from '../src/services/checkInRules';
import { Booking } from '../src/models';

const DATE = '2026-09-15';
const at = (h: number, m = 0) => new Date(2026, 8, 15, h, m);

// 3:00–4:00 PM booking. Check-in window: 3:00 PM – 3:10 PM.
function booking(over: Partial<Booking> = {}): Booking {
  return {
    id: 'RB-1', roomId: 'A-204', userId: 'u1', date: DATE, startMin: 900, endMin: 960,
    purpose: null, attendees: null, status: 'confirmed', createdAt: '', cancelledAt: null, checkedInAt: null,
    ...over,
  };
}

describe('checkInState', () => {
  it('is too early before the start time', () => {
    expect(checkInState(booking(), at(14, 59)).kind).toBe('too_early');
  });
  it('opens exactly at the start time, with 10 minutes to check in', () => {
    const s = checkInState(booking(), at(15, 0));
    expect(s.kind).toBe('open');
    if (s.kind === 'open') expect(s.msLeft).toBe(10 * 60_000);
  });
  it('is still open just before start + 10 min', () => {
    expect(checkInState(booking(), at(15, 9)).kind).toBe('open');
  });
  it('is missed (no-show) at start + 10 min', () => {
    expect(checkInState(booking(), at(15, 10)).kind).toBe('missed');
    expect(isNoShow(booking(), at(15, 10))).toBe(true);
  });
  it('a checked-in booking is never a no-show', () => {
    const b = booking({ checkedInAt: at(14, 58).toISOString() });
    expect(checkInState(b, at(15, 30)).kind).toBe('checked_in');
    expect(isNoShow(b, at(17))).toBe(false);
  });
  it('ignores cancelled and released bookings', () => {
    expect(checkInState(booking({ status: 'cancelled' }), at(15)).kind).toBe('not_applicable');
    expect(checkInState(booking({ status: 'released' }), at(15)).kind).toBe('not_applicable');
  });
});

describe('validateCheckIn', () => {
  it('allows the booker inside the window', () => {
    expect(() => validateCheckIn(booking(), 'u1', at(15, 5))).not.toThrow();
  });
  it('rejects someone else', () => {
    expect(() => validateCheckIn(booking(), 'u2', at(15, 5))).toThrow(/Only the person who booked/);
  });
  it('rejects too early, too late and twice', () => {
    expect(() => validateCheckIn(booking(), 'u1', at(14, 50))).toThrow(/opens at the start time \(3:00 PM\)/);
    expect(() => validateCheckIn(booking(), 'u1', at(15, 10))).toThrow(/Too late/);
    expect(() => validateCheckIn(booking({ checkedInAt: 'x' }), 'u1', at(15))).toThrow(CheckInError);
  });
});

describe('formatCountdown', () => {
  it('formats minutes and seconds, and hours for long waits', () => {
    expect(formatCountdown(754_000)).toBe('12:34');
    expect(formatCountdown(5_000)).toBe('0:05');
    expect(formatCountdown(-1)).toBe('0:00');
    expect(formatCountdown(65 * 60_000)).toBe('1h 05m');
  });
});
