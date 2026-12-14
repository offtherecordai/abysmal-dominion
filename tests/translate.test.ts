import { describe, expect, it } from 'vitest';
import { DE } from '../src/platform/lang/de';
import { ES } from '../src/platform/lang/es';
import { PT } from '../src/platform/lang/pt';
import { translateText } from '../src/platform/translate';
import { BANNED } from './banned';

describe('Beta interface translations', () => {
  it('German, Spanish and Portuguese translate the same phrases, none left blank', () => {
    const keys = Object.keys(PT).sort();
    expect(Object.keys(DE).sort()).toEqual(keys);
    expect(Object.keys(ES).sort()).toEqual(keys);
    for (const t of [DE, ES, PT]) for (const v of Object.values(t)) expect(v.trim().length).toBeGreaterThan(0);
    expect(keys.length).toBeGreaterThan(200);
  });
  it('swaps exact phrases, keeps ALL-CAPS labels in capitals and the spacing around them, and leaves names alone', () => {
    expect(translateText('de', 'Settings')).toBe('Einstellungen');
    expect(translateText('de', 'CLAIM')).toBe('ABHOLEN');
    expect(translateText('es', '  Upgrade ')).toBe('  Mejorar ');
    expect(translateText('pt', 'Rory "Cinder" Shaw')).toBe('Rory "Cinder" Shaw');
    expect(translateText('de', 'Lv 4')).toBe('Lv 4');
  });
  it('the English keys use the game\'s vocabulary only', () => {
    for (const k of Object.keys(PT)) for (const b of BANNED) expect(k.toLowerCase().includes(b), `${k} ~ ${b}`).toBe(false);
  });
});
