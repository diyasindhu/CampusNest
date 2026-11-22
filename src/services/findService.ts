// Find a Room: ranking helpers shared by the Find screen and the AI Assistant. Pure, no I/O.
import { CONFIG } from '../config';
import { Room } from '../models';

/**
 * Orders rooms by how well they fit the group: the smallest room that still seats everyone
 * comes first, so 8 people get an 8-seat study room before a 120-seat hall.
 * Rooms that are too small go last (normally they are already filtered out).
 */
export function rankBySize(rooms: Room[], attendees: number | null | undefined): Room[] {
  const need = attendees && attendees > 0 ? attendees : 1;
  return [...rooms].sort((a, b) => {
    const aFits = a.capacity >= need;
    const bFits = b.capacity >= need;
    if (aFits !== bFits) return aFits ? -1 : 1;
    return a.capacity - need - (b.capacity - need) || a.id.localeCompare(b.id);
  });
}

/** Moves a time window by `deltaMin`, keeping its length and staying inside operating hours. Null if it can't. */
export function shiftWindow(startMin: number, endMin: number, deltaMin: number): { startMin: number; endMin: number } | null {
  const s = startMin + deltaMin;
  const e = endMin + deltaMin;
  if (s < CONFIG.dayStartMin || e > CONFIG.dayEndMin) return null;
  return { startMin: s, endMin: e };
}
