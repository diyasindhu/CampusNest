import { hasCriteria, localParse, mergeSearch, sanitizeAssistantJSON } from '../src/ai/assistant';

// Tuesday 15 Sept 2026, 10:20 AM
const NOW = new Date(2026, 8, 15, 10, 20);
const H = (h: number) => h * 60;

describe('localParse (offline assistant)', () => {
  it('understands group size, tomorrow, time and facilities', () => {
    const q = localParse('Need a room for 8 people tomorrow at 3 pm with a projector', NOW);
    expect(q.minCapacity).toBe(8);
    expect(q.date).toBe('2026-09-16');
    expect(q.startMin).toBe(H(15));
    expect(q.endMin).toBe(H(16));
    expect(q.facilities).toEqual(['projector']);
  });

  it('does not mistake "for 3 pm" for 3 people', () => {
    const q = localParse('study room for 3 pm', NOW);
    expect(q.minCapacity).toBeNull();
    expect(q.startMin).toBe(H(15));
    expect(q.type).toBe('study_room');
  });

  it('reads ranges, weekdays and room types', () => {
    const q = localParse('Seminar hall with a mic on Friday 2-4 pm', NOW);
    expect(q.type).toBe('seminar_hall');
    expect(q.facilities).toEqual(['mic']);
    expect(q.date).toBe('2026-09-18');
    expect([q.startMin, q.endMin]).toEqual([H(14), H(16)]);
  });

  it('handles "right now" and computers', () => {
    const q = localParse('lab with computers right now', NOW);
    expect(q.type).toBe('lab');
    expect(q.facilities).toEqual(['computers']);
    expect(q.date).toBe('2026-09-15');
    expect(q.startMin).toBe(H(10));
  });

  it('reads 24-hour times and durations', () => {
    const q = localParse('team of 5 at 13:00 for 2 hours', NOW);
    expect(q.minCapacity).toBe(5);
    expect([q.startMin, q.endMin]).toEqual([H(13), H(15)]);
  });

  it('finds nothing in small talk', () => {
    expect(hasCriteria(localParse('hello, how are you?', NOW))).toBe(false);
  });
});

describe('mergeSearch (follow-ups)', () => {
  it('keeps the earlier search and changes only what is new', () => {
    const first = localParse('room for 8 tomorrow at 3 pm with a projector', NOW);
    const merged = mergeSearch(first, localParse('make it 20 people', NOW));
    expect(merged.minCapacity).toBe(20);
    expect(merged.date).toBe('2026-09-16');
    expect(merged.startMin).toBe(H(15));
    expect(merged.facilities).toEqual(['projector']);
  });
});

describe('sanitizeAssistantJSON', () => {
  it('turns a malformed answer into a safe empty reply', () => {
    expect(sanitizeAssistantJSON('garbage', '2026-09-15')).toEqual({ reply: '', search: null });
  });
  it('drops invalid search fields and markdown', () => {
    const r = sanitizeAssistantJSON(
      { reply: '**Sure!** Here you go.', search: { type: 'spaceship', minCapacity: 6, facilities: ['laser'], date: '2026-09-16' } },
      '2026-09-15',
    );
    expect(r.reply).toBe('Sure! Here you go.');
    expect(r.search).toMatchObject({ type: null, minCapacity: 6, facilities: [], date: '2026-09-16' });
  });
  it('treats an empty search as no search', () => {
    expect(sanitizeAssistantJSON({ reply: 'Hi', search: {} }, '2026-09-15').search).toBeNull();
  });
});
