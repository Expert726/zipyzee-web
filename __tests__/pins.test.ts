import { describe, expect, it } from 'vitest';
import { parsePins, pinnedFirst, togglePin } from '@/lib/pins';

describe('pinned tools', () => {
  it('adds at the end and removes, keeping the others in place', () => {
    expect(togglePin(['a', 'b'], 'c')).toEqual(['a', 'b', 'c']);
    expect(togglePin(['a', 'b', 'c'], 'b')).toEqual(['a', 'c']);
  });

  it('lists pinned tools first, in the order pinned', () => {
    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
    expect(pinnedFirst(list, ['c', 'gone', 'b']).map((x) => x.id)).toEqual(['c', 'b', 'a', 'd']);
  });

  it('reads saved pins and ignores bad data', () => {
    expect(parsePins(null)).toEqual([]);
    expect(parsePins('not json')).toEqual([]);
    expect(parsePins('{"a":1}')).toEqual([]);
    expect(parsePins('["a",2,"a","b"]')).toEqual(['a', 'b']);
  });
});
