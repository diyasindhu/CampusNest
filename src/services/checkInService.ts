// Check-in and automatic no-show release (database side). Rules live in checkInRules.ts.
import type { SQLiteDatabase } from 'expo-sqlite';
import { CONFIG } from '../config';
import { getBookingById, markCheckedIn, releaseNoShows } from '../repositories/bookingRepo';
import { nowMin, todayStr } from '../utils/time';
import { CheckInError, validateCheckIn } from './checkInRules';
import { cancelReminder } from './notificationService';

export * from './checkInRules';

/**
 * Frees every room whose booker didn't check in within the grace period.
 * Called before screens load data and inside createBooking, so a no-show slot
 * shows up as free (and can be booked) straight away.
 */
export async function releaseExpiredBookings(now: Date = new Date(), db?: SQLiteDatabase): Promise<string[]> {
  const ids = await releaseNoShows(todayStr(now), nowMin(now), CONFIG.checkInGraceMin, now.toISOString(), db);
  for (const id of ids) {
    try { await cancelReminder(id); } catch { /* best effort */ }
  }
  return ids;
}

/** Student taps "I'm here". Throws CheckInError if it's too early, too late or not theirs. */
export async function checkIn(bookingId: string, userId: string, now: Date = new Date()): Promise<void> {
  const booking = await getBookingById(bookingId);
  validateCheckIn(booking, userId, now);
  const ok = await markCheckedIn(bookingId, now.toISOString());
  if (!ok) throw new CheckInError('Could not check in. The booking may have just been released.');
  try { await cancelReminder(bookingId); } catch { /* best effort */ }
}
