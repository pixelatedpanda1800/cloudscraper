import type { SimState } from './types';

/** FNV-1a over the whole state, field by field in name order, so nothing can be
 *  left out. Equal hashes over a long run mean two games played identically.
 *  It is a replay and corruption check, not a cryptographic promise. */
export function hashState(state: SimState): number {
  let h = 0x811c9dc5;
  const byte = (b: number) => { h = Math.imul(h ^ (b & 0xff), 0x01000193); };
  const int = (v: number) => { byte(v); byte(v >>> 8); byte(v >>> 16); byte(v >>> 24); };
  const text = (s: string) => { int(s.length); for (let i = 0; i < s.length; i++) byte(s.charCodeAt(i)); };
  const walk = (v: unknown): void => {
    if (typeof v === 'number') {
      const q = Math.round(v * 1048576); // ignore differences no one could see
      int(q | 0); int(Math.floor(q / 4294967296) | 0);
    } else if (typeof v === 'string') { byte(1); text(v); }
    else if (typeof v === 'boolean') byte(v ? 3 : 2);
    else if (v === null || v === undefined) byte(4);
    else if (Array.isArray(v)) { byte(5); int(v.length); for (const q of v) walk(q); }
    else { byte(6); for (const k of Object.keys(v as object).sort()) { text(k); walk((v as Record<string, unknown>)[k]); } }
  };
  walk(state);
  return h >>> 0;
}
