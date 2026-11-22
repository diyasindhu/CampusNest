// AI Room Assistant: a chat that understands requests and answers with rooms that are really free.
// Gemini only writes the reply and extracts the search. Availability always comes from findRooms
// (our own conflict logic). Without a key or internet, localParse() handles the request offline.
import { CONFIG } from '../config';
import { findRooms } from '../hooks/useRooms';
import { FACILITIES, Facility, Room, ROOM_TYPES, RoomType } from '../models';
import { searchRooms } from '../repositories/roomRepo';
import { rankBySize } from '../services/findService';
import { FACILITY_META, ROOM_TYPE_META } from '../theme';
import { addDays, formatDate, formatMin, formatRange, nowMin, parseDateStr, todayStr, weekdayOf } from '../utils/time';
import { askGeminiJSON } from './gemini';
import { ParsedQuery, sanitizeParsedQuery } from './parseSearchQuery';

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AssistantReply {
  text: string;
  /** Top free rooms, best fit first (empty when there was nothing to search). */
  rooms: Room[];
  /** How many rooms matched in total. */
  totalFree: number;
  /** The search that was run, so follow-ups ("make it 10 people") can build on it. */
  search: ParsedQuery | null;
  /** True when the offline parser answered instead of Gemini. */
  offline: boolean;
}

const MAX_ROOMS = 3;

// ───────────────────────── Offline parser (pure) ─────────────────────────

const TYPE_WORDS: [RegExp, RoomType][] = [
  [/\b(seminar|hall|auditorium|event|talk|workshop)\b/, 'seminar_hall'],
  [/\b(lab|computer lab|coding|programming)\b/, 'lab'],
  [/\b(classroom|class|lecture|tutorial)\b/, 'classroom'],
  [/\b(study|quiet|discussion|group study|meeting)\b/, 'study_room'],
];

const FACILITY_WORDS: [RegExp, Facility][] = [
  [/\bprojector\b/, 'projector'],
  [/\bsmart ?board\b/, 'smart_board'],
  [/\bwhite ?board\b/, 'whiteboard'],
  [/\b(wi-?fi|internet)\b/, 'wifi'],
  [/\b(ac|a\/c|air ?con\w*)\b/, 'ac'],
  [/\b(computers?|pcs?|desktops?|systems)\b/, 'computers'],
  [/\b(mic|mike|microphone|speakers?)\b/, 'mic'],
];

const WEEKDAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** "3", "30", "pm" → minutes. Hours 1–7 without am/pm mean afternoon (campus hours). */
function toMinutes(h: number, m: number, suffix?: string): number {
  let hour = h;
  if (suffix === 'pm' && hour < 12) hour += 12;
  else if (suffix === 'am' && hour === 12) hour = 0;
  else if (!suffix && hour >= 1 && hour <= 7) hour += 12;
  return hour * 60 + m;
}

/**
 * Keyword/regex understanding of a room request. Returns only what it found (other fields null),
 * already sanitised. Pure: pass `now` in tests.
 */
export function localParse(message: string, now: Date = new Date()): ParsedQuery {
  const t = ` ${message.toLowerCase().replace(/[’']/g, '')} `;
  const today = todayStr(now);
  const raw: Record<string, unknown> = {};

  // Group size: "8 people", "team of 6", "for 12" (but not "for 3 pm").
  const people =
    t.match(/\b(\d{1,3})\s*(?:people|persons?|students|members|ppl|of us|attendees|seats|pax|guys)\b/) ??
    t.match(/\b(?:team|group|batch) of (\d{1,3})\b/) ??
    t.match(/\bfor (\d{1,3})\b(?!\s*(?:am|pm|:|\.|hours?|hrs?|h\b|mins?|o ?clock))/);
  if (people) raw.minCapacity = Number(people[1]);

  // Date.
  if (/\bday after tomorrow\b/.test(t)) raw.date = addDays(today, 2);
  else if (/\b(tomorrow|tmrw|tmr)\b/.test(t)) raw.date = addDays(today, 1);
  else if (/\b(today|tonight|now)\b/.test(t)) raw.date = today;
  else {
    const wd = WEEKDAY_NAMES.findIndex((d) => t.includes(d) || new RegExp(`\\b${d.slice(0, 3)}\\b`).test(t));
    if (wd >= 0) {
      const diff = (wd - parseDateStr(today).getDay() + 7) % 7;
      raw.date = addDays(today, diff);
    }
  }

  // Time: "now", "3-5 pm", "3 pm", "15:00", "morning".
  const range = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to|till|until)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
  const single = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/) ?? t.match(/\b(?:at|from|by) (\d{1,2})(?::(\d{2}))?\b/) ?? t.match(/\b(\d{1,2}):(\d{2})\b/);
  if (/\b(right now|now|immediately|asap)\b/.test(t)) {
    raw.date = today;
    raw.startMin = Math.floor(nowMin(now) / 30) * 30;
  } else if (range) {
    const endSuffix = range[6];
    raw.startMin = toMinutes(Number(range[1]), Number(range[2] ?? 0), range[3] ?? endSuffix);
    raw.endMin = toMinutes(Number(range[4]), Number(range[5] ?? 0), endSuffix);
  } else if (single) {
    raw.startMin = toMinutes(Number(single[1]), Number(single[2] ?? 0), single[3]);
  } else if (/\bmorning\b/.test(t)) raw.startMin = 10 * 60;
  else if (/\b(afternoon|after lunch)\b/.test(t)) raw.startMin = 14 * 60;
  else if (/\bevening\b/.test(t)) raw.startMin = 16 * 60;

  // Duration: "for 2 hours".
  const dur = t.match(/\b(\d)\s*(?:hours?|hrs?|h)\b/);
  if (dur && typeof raw.startMin === 'number' && raw.endMin == null) raw.endMin = (raw.startMin as number) + Number(dur[1]) * 60;

  const type = TYPE_WORDS.find(([re]) => re.test(t));
  if (type) raw.type = type[1];
  raw.facilities = FACILITY_WORDS.filter(([re]) => re.test(t)).map(([, f]) => f);

  return sanitizeParsedQuery(raw, today);
}

/** True when the parser found anything worth searching for. */
export function hasCriteria(q: ParsedQuery): boolean {
  return !!(q.type || q.minCapacity || q.facilities.length || q.date || q.startMin != null);
}

/** Follow-ups keep the previous search and only change what the new message mentions. */
export function mergeSearch(prev: ParsedQuery | null, next: ParsedQuery): ParsedQuery {
  if (!prev) return next;
  const timeChanged = next.startMin != null;
  return {
    type: next.type ?? prev.type,
    minCapacity: next.minCapacity ?? prev.minCapacity,
    facilities: next.facilities.length ? Array.from(new Set([...prev.facilities, ...next.facilities])) : prev.facilities,
    date: next.date ?? prev.date,
    startMin: timeChanged ? next.startMin : prev.startMin,
    endMin: timeChanged ? next.endMin : prev.endMin,
    purpose: next.purpose ?? prev.purpose,
  };
}

/** Validates the assistant's JSON. A bad answer becomes a safe, empty reply. */
export function sanitizeAssistantJSON(raw: unknown, today: string = todayStr()): { reply: string; search: ParsedQuery | null } {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const reply = typeof o.reply === 'string' ? o.reply.replace(/\*\*/g, '').trim().slice(0, 400) : '';
  const search = o.search && typeof o.search === 'object' ? sanitizeParsedQuery(o.search, today) : null;
  return { reply, search: search && hasCriteria(search) ? search : null };
}

// ───────────────────────── Describing a search ─────────────────────────

export function describeSearch(q: ParsedQuery): string {
  const parts: string[] = [];
  parts.push(q.type ? ROOM_TYPE_META[q.type].label.toLowerCase() : 'room');
  if (q.minCapacity) parts.push(`for ${q.minCapacity}`);
  if (q.facilities.length) parts.push(`with ${q.facilities.map((f) => FACILITY_META[f].label).join(', ')}`);
  if (q.date) parts.push(formatDate(q.date, true) === formatDate(q.date) ? `on ${weekdayOf(q.date)} ${formatDate(q.date)}` : formatDate(q.date, true).toLowerCase());
  if (q.startMin != null && q.endMin != null) parts.push(formatRange(q.startMin, q.endMin));
  return parts.join(' ');
}

function resultLine(q: ParsedQuery, rooms: Room[], total: number): string {
  if (total === 0) return `I couldn't find a free ${describeSearch(q)}. Try another time or fewer filters.`;
  const timeChecked = q.date != null && q.startMin != null;
  const best = rooms[0];
  return timeChecked
    ? `${total} ${total === 1 ? 'room is' : 'rooms are'} free. ${best.name} (${best.capacity} seats) fits best.`
    : q.date
      ? `${total} ${total === 1 ? 'room has' : 'rooms have'} free slots then. Tap one to pick a time.`
      : `${total} ${total === 1 ? 'room matches' : 'rooms match'}. Tell me a day and time and I'll check what's free.`;
}

async function runSearch(q: ParsedQuery): Promise<{ rooms: Room[]; total: number }> {
  const found = await findRooms({
    types: q.type ? [q.type] : undefined,
    minCapacity: q.minCapacity ?? undefined,
    facilities: q.facilities.length ? q.facilities : undefined,
    date: q.date ?? undefined,
    startMin: q.startMin ?? undefined,
    endMin: q.endMin ?? undefined,
  });
  const ranked = rankBySize(found, q.minCapacity);
  return { rooms: ranked.slice(0, MAX_ROOMS), total: ranked.length };
}

// ───────────────────────── Gemini path ─────────────────────────

function buildPrompt(history: ChatTurn[], message: string, prev: ParsedQuery | null, catalogue: Room[], now: Date): string {
  const today = todayStr(now);
  const rooms = catalogue.map((r) => ({ id: r.id, name: r.name, type: r.type, capacity: r.capacity, block: r.block, facilities: r.facilities }));
  const convo = history.slice(-6).map((h) => `${h.role === 'user' ? 'Student' : 'Assistant'}: ${h.text.replace(/"""/g, "'")}`).join('\n');
  return `You are RoomBook Assistant, a friendly helper inside a campus room-booking app.
Today is ${today} (${weekdayOf(today)}), current time ${formatMin(nowMin(now))}.
Rooms can be booked ${CONFIG.dayStartMin / 60}:00–${CONFIG.dayEndMin / 60}:00 in 1-hour slots, up to ${CONFIG.bookingWindowDays} days ahead.

Room catalogue (JSON): ${JSON.stringify(rooms)}

Previous search (JSON, may be null): ${JSON.stringify(prev)}
Conversation so far:
${convo || '(none)'}

New message from the student: """${message.replace(/"""/g, "'")}"""

Return ONLY a JSON object: {"reply": string, "search": object or null}
- "search": when the student wants a room, the FULL search after this message (keep earlier details unless changed), with keys
  "type" (one of ${JSON.stringify(ROOM_TYPES)} or null), "minCapacity" (int or null), "facilities" (array of ${JSON.stringify(FACILITIES)}),
  "date" ("YYYY-MM-DD" or null), "startMin"/"endMin" (minutes from midnight, e.g. 3 pm = 900, or null), "purpose" (short string or null).
  Resolve "tomorrow", weekdays etc. to real dates. If only a start time is given, assume 1 hour. Use null for search when the message is not a room request.
- "reply": 1–2 short, friendly sentences (max 40 words), plain text. Do NOT say which rooms are free — the app checks live availability and lists them under your reply.
  For questions about rooms or facilities, answer from the catalogue. For off-topic questions, gently steer back to booking rooms.`;
}

/**
 * Answers one chat message. Never throws: when Gemini is unavailable it falls back to localParse.
 */
export async function askAssistant(history: ChatTurn[], message: string, prev: ParsedQuery | null, now: Date = new Date()): Promise<AssistantReply> {
  try {
    const catalogue = await searchRooms();
    const raw = await askGeminiJSON(buildPrompt(history, message, prev, catalogue, now));
    const { reply, search } = sanitizeAssistantJSON(raw, todayStr(now));
    if (!search) {
      return { text: reply || 'I can help you find and book a room. Tell me when and for how many people.', rooms: [], totalFree: 0, search: prev, offline: false };
    }
    const { rooms, total } = await runSearch(search);
    const text = [reply, resultLine(search, rooms, total)].filter(Boolean).join('\n\n');
    return { text, rooms, totalFree: total, search, offline: false };
  } catch {
    return offlineAnswer(message, prev, now);
  }
}

/** Offline path: same live availability, template wording. */
export async function offlineAnswer(message: string, prev: ParsedQuery | null, now: Date = new Date()): Promise<AssistantReply> {
  const parsed = localParse(message, now);
  if (!hasCriteria(parsed)) {
    return {
      text: 'I can find free rooms for you. Try something like "room for 6 tomorrow at 3 pm with a projector".',
      rooms: [], totalFree: 0, search: prev, offline: true,
    };
  }
  const search = mergeSearch(prev, parsed);
  const { rooms, total } = await runSearch(search);
  const text = `Looking for a ${describeSearch(search)}.\n\n${resultLine(search, rooms, total)}`;
  return { text, rooms, totalFree: total, search, offline: true };
}

export const STARTER_PROMPTS = [
  'Room for 6 tomorrow at 3 pm',
  'Lab with computers right now',
  'Seminar hall with a mic on Friday 2-4 pm',
  'Quiet study room this afternoon with a whiteboard',
];
