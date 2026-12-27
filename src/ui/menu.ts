import type { SlotInfo } from '../persist';
import { SLOTS } from '../persist';
import { plural } from '../names';
import { TITLE } from '../view/title';
import { act, choice, el } from './dom';
import { KEY_ACTIONS, defaults, keyName, type KeyAction, type Settings } from './settings';

/** The title page and the settings page. */
export const INTENSITY = [[0, 'Gentle'], [1, 'Standard'], [2, 'Wild']] as const;
const INTENSITY_NOTES = ['High water does less damage and smog wears people down less.', 'The tower as designed.', 'High water and smog both hit hard.'];

export interface MenuCalls { begin: (slot: string, intensity: number) => void; resume: (slot: string) => void; settings: () => void; back: (() => void) | null }
export function drawTitle(panel: HTMLElement, slots: (SlotInfo | null)[], calls: MenuCalls): void {
  let intensity = 1, sure = '';
  const note = el('p', { className: 'small', textContent: INTENSITY_NOTES[1] });
  const pick = choice('Weather and water', INTENSITY, 1, (v) => { intensity = v; note.textContent = INTENSITY_NOTES[v]; });
  panel.replaceChildren(
    el('h1', { textContent: TITLE }), el('p', { className: 'lead', textContent: 'A pier, a pipe and a promise. Build from the dark water at the bottom towards the sun nobody has seen.' }),
    ...slots.map((info, i) => {
      const slot = SLOTS[i], fresh = act(`new${i}`, info ? 'Start again' : 'Start a tower', () => {
        if (info && sure !== slot) { sure = slot; fresh.textContent = 'Replace this tower?'; return; }
        calls.begin(slot, intensity);
      }, { className: info ? '' : 'main' });
      return el('section', { className: 'slot' },
        el('div', {}, el('h2', { textContent: `Tower ${i + 1}` }), el('p', { textContent: info ? `Day ${info.day}, ${plural(info.people, 'person', 'people')}${info.through ? ', through the Lid' : ''}. Saved ${new Date(info.savedAtIso).toLocaleDateString()}` : 'Empty' })),
        el('div', { className: 'tabs' }, info && act(`go${i}`, 'Continue', () => calls.resume(slot), { className: 'main' }), fresh));
    }),
    pick.node, note,
    el('div', { className: 'tabs' }, calls.back && act('back', 'Back to the tower', calls.back), act('settings', 'Settings', calls.settings)),
  );
}

export function drawSettings(panel: HTMLElement, s: Settings, changed: () => void, playtest: () => void, close: () => void): void {
  const tick = (key: 'calm' | 'mild' | 'high' | 'tally', label: string) => { const box = el('input', { type: 'checkbox', checked: s[key], onchange: () => { s[key] = box.checked; changed(); } }); return el('label', {}, box, label); };
  const slide = (key: 'volume' | 'music', label: string) => { const bar = el('input', { type: 'range', min: '0', max: '100', step: '5', value: String(s[key]), oninput: () => { s[key] = Number(bar.value); changed(); } }); return el('label', { className: 'slide' }, label, bar); };
  const redo = () => drawSettings(panel, s, changed, playtest, close);
  const key = (k: KeyAction) => {
    const b = act(`key-${k}`, keyName(s.keys[k]), () => {
      b.textContent = 'Press a key';
      b.onkeydown = (e) => {
        e.preventDefault(); e.stopPropagation();
        if (['Escape', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key) || /^[1-4]$/.test(e.key) || e.key.startsWith('Arrow')) { redo(); return; }
        const next = e.key.length === 1 ? e.key.toLowerCase() : e.key, clash = (Object.keys(KEY_ACTIONS) as KeyAction[]).find((q) => s.keys[q] === next);
        if (clash) s.keys[clash] = s.keys[k]; // swap, so nothing is left without a key
        s.keys[k] = next; changed(); redo();
      };
    });
    return el('div', { className: 'key' }, KEY_ACTIONS[k], b);
  };
  panel.replaceChildren(
    el('div', { className: 'head' }, el('h2', { textContent: 'Settings' }), act('close', 'Close', close)),
    el('h3', { textContent: 'Sound' }), slide('volume', 'Everything'), slide('music', 'Music'),
    el('h3', { textContent: 'Picture' }), tick('calm', 'Fewer flashes and less motion'), tick('mild', 'Lighter rain and smog'), tick('high', 'Small lamps and full rain (turn off if the game is slow)'),
    choice('Text size', [[90, 'Small'], [100, 'Normal'], [115, 'Large'], [130, 'Largest']] as const, s.text as 100, (v) => { s.text = v; changed(); }).node,
    el('h3', { textContent: 'Play' }), tick('tally', 'Pause for the Tally each dawn'),
    el('h3', { textContent: 'Keys' }), ...(Object.keys(KEY_ACTIONS) as KeyAction[]).map(key), el('p', { className: 'small', textContent: '1 to 4 set the speed. Arrows look around, + and − zoom, Escape puts a tool down.' }),
    el('div', { className: 'tabs' }, act('reset', 'Put it all back', () => { Object.assign(s, defaults()); changed(); redo(); }), act('tune', 'Playtest numbers', playtest)),
  );
}
