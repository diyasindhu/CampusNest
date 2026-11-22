// Check-in rules. Pure functions (no I/O), so they are easy to unit test.
//
// Timeline for a booking that starts at S (with the default config, opens = 0 and grace = 10):
//   S - checkInOpensMin ........ S ........ S + checkInGraceMin
//   |<-------- check-in open -------------->|
//   e.g. a 4:00–5:00 PM booking: check in between 4:00 and 4:10 PM.
//   If nobody has checked in by S + grace, the booking is released (no-show) and the slot is free.
import { CONFIG } from '../config';
import { Booking } from '../models';
import { formatMin, toDateTime } from '../utils/time';

export type CheckInState =
  | { kind: 'not_applicable' } // cancelled or already released
  | { kind: 'too_early'; opensAt: Date }
  | { kind: 'open'; deadline: Date; msLeft: number }
  | { kind: 'checked_in'; at: Date }
  | { kind: 'missed'; deadline: Date }; // grace passed, the next sweep releases it

export function checkInOpensAt(b: Pick<Booking, 'date' | 'startMin'>): Date {
  return toDateTime(b.date, b.startMin - CONFIG.checkInOpensMin);
}

export function checkInDeadline(b: Pick<Booking, 'date' | 'startMin'>): Date {
  return toDateTime(b.date, b.startMin + CONFIG.checkInGraceMin);
}

export function checkInState(b: Booking, now: Date = new Date()): CheckInState {
  if (b.status !== 'confirmed') return { kind: 'not_applicable' };
  if (b.checkedInAt) return { kind: 'checked_in', at: new Date(b.checkedInAt) };
  const opensAt = checkInOpensAt(b);
  const deadline = checkInDeadline(b);
  if (now < opensAt) return { kind: 'too_early', opensAt };
  if (now >= deadline) return { kind: 'missed', deadline };
  return { kind: 'open', deadline, msLeft: deadline.getTime() - now.getTime() };
}

/** True when this booking should be released because nobody checked in. */
export function isNoShow(b: Booking, now: Date = new Date()): boolean {
  return checkInState(b, now).kind === 'missed';
}

/** 754_000 ms → "12:34"; over an hour → "1h 05m". */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class CheckInError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CheckInError';
    Object.setPrototypeOf(this, CheckInError.prototype);
  }
}

/** Throws CheckInError with a friendly message when check-in isn't allowed right now. */
export function validateCheckIn(b: Booking | null, userId: string, now: Date = new Date()): void {
  if (!b) throw new CheckInError('Booking not found.');
  if (b.userId !== userId) throw new CheckInError('Only the person who booked can check in.');
  const state = checkInState(b, now);
  if (state.kind === 'checked_in') throw new CheckInError('You are already checked in.');
  if (state.kind === 'not_applicable') throw new CheckInError('This booking is no longer active.');
  if (state.kind === 'too_early') {
    const opens = formatMin(b.startMin - CONFIG.checkInOpensMin);
    throw new CheckInError(
      CONFIG.checkInOpensMin > 0
        ? `Check-in opens ${CONFIG.checkInOpensMin} minutes before your booking starts (${opens}).`
        : `Check-in opens at the start time (${opens}).`,
    );
  }
  if (state.kind === 'missed') throw new CheckInError('Too late. The check-in window has closed and the room was released.');
}
