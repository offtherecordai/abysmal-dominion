import { describe, expect, it } from 'vitest';
import { coordText, linkCoords, parseCoords } from '../src/ui/coords';

describe('coordinates in text', () => {
  it('reads a typed or pasted pair in the usual spellings', () => {
    for (const t of ['45, 62', '45,62', '45 62', 'X 45 Y 62', 'x:45 y:62', 'X:45, Y:62', '(45, 62)', 'X 45 · Y 62', ' X=45 / Y=62 ', coordText({ X: 45, Y: 62 })]) expect(parseCoords(t), t).toEqual({ X: 45, Y: 62 });
    for (const t of ['', '45', 'hello', '45, 62, 7', 'X 45 Y', '4 5 6 2']) expect(parseCoords(t), t).toBeNull();
    expect(parseCoords('500, 2')).toEqual({ X: 500, Y: 2 });
  });
  it('links coordinates on the map and escapes everything else', () => {
    const h = linkCoords('Meet at X:45 Y:62 <b>now</b> or (150, 150), not (999, 1) & not 3, 4');
    expect(h.match(/data-act="gocoord"/g)!.length).toBe(2);
    expect(h).toContain('data-v="45,62"'); expect(h).toContain('data-v="150,150"');
    expect(h).toContain('&lt;b&gt;now&lt;/b&gt;'); expect(h).toContain('(999, 1) &amp; not 3, 4');
    expect(linkCoords('X 45 · Y 62')).toContain('data-v="45,62"');
    expect(linkCoords('plain "text"')).toBe('plain &quot;text&quot;');
  });
});
