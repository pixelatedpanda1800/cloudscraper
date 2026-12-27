/** Choices that belong to the player, not to a tower. Kept in this browser. */
export const KEY_ACTIONS = { pause: 'Pause', build: 'Build menu', lines: 'Draw a lift line', remove: 'Remove', layers: 'Next overlay', undo: 'Undo', charter: 'Charter' } as const;
export type KeyAction = keyof typeof KEY_ACTIONS;
export interface Settings { calm: boolean; mild: boolean; high: boolean; text: number; volume: number; music: number; tally: boolean; keys: Record<KeyAction, string> }

const KEY = 'rise-settings';
export const defaults = (): Settings => ({
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches, mild: false, high: true, text: 100, volume: 70, music: 60, tally: true,
  keys: { pause: ' ', build: 'b', lines: 'l', remove: 'x', layers: 'Tab', undo: 'u', charter: 'c' },
});
export function loadSettings(): Settings {
  const base = defaults();
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return { ...base, ...kept, keys: { ...base.keys, ...kept.keys } };
  } catch { return base; }
}
export function keepSettings(s: Settings): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* a private window simply forgets */ } }
export const keyName = (k: string): string => (k === ' ' ? 'Space' : k.length === 1 ? k.toUpperCase() : k);
