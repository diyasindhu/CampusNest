import { rankBySize, shiftWindow } from '../src/services/findService';
import { Room } from '../src/models';

const room = (id: string, capacity: number): Room => ({
  id, name: id, type: 'study_room', capacity, block: 'A', floor: 1, facilities: [], isActive: true, imageKey: null,
});

describe('rankBySize', () => {
  const rooms = [room('HALL', 120), room('S-8', 8), room('C-40', 40), room('S-4', 4), room('S-10', 10)];

  it('puts the smallest room that seats everyone first', () => {
    expect(rankBySize(rooms, 8).map((r) => r.id)).toEqual(['S-8', 'S-10', 'C-40', 'HALL', 'S-4']);
  });
  it('sends rooms that are too small to the end', () => {
    expect(rankBySize(rooms, 30).slice(-3).map((r) => r.id)).toEqual(['S-4', 'S-8', 'S-10']);
  });
  it('breaks ties by id and does not mutate the input', () => {
    const tied = [room('B', 10), room('A', 10)];
    expect(rankBySize(tied, 5).map((r) => r.id)).toEqual(['A', 'B']);
    expect(tied[0].id).toBe('B');
  });
  it('treats a missing group size as 1 person', () => {
    expect(rankBySize(rooms, null)[0].id).toBe('S-4');
  });
});

describe('shiftWindow', () => {
  it('moves the window and keeps its length', () => {
    expect(shiftWindow(900, 1020, 60)).toEqual({ startMin: 960, endMin: 1080 });
  });
  it('refuses to leave operating hours', () => {
    expect(shiftWindow(540, 600, -60)).toBeNull(); // before 9:00
    expect(shiftWindow(1020, 1080, 60)).toBeNull(); // after 18:00
  });
});
