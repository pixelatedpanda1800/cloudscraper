import { MODULE_NAMES } from '../names';
import { CATALOG } from '../sim/catalog';
import { FACILITY_KINDS, FACILITY_TUNING_FIELDS, TUNING_FIELDS, diffFromDefaults, validateTuningPatch } from '../sim/sim';
import type { Tuning, TuningPatch } from '../sim/sim';
import { el } from './dom';

/** Playtest numbers saved for every new game. Saved towers carry their own. */
const KEY = 'cloudscraper-tuning-defaults';

export function savedTuning(): TuningPatch | undefined {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return undefined;
    const patch = JSON.parse(raw) as TuningPatch;
    return validateTuningPatch(patch) === null ? patch : undefined;
  } catch {
    return undefined;
  }
}

const valueAt = (t: Tuning, path: string): number => path.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown>)[k], t) as number;

/** Edits go through the setTuning action, so they are logged and replay exactly. */
export function renderTuning(panel: HTMLElement, tuning: Tuning, apply: (patch: TuningPatch) => void, close: () => void): void {
  const field = (path: string, label: string): HTMLInputElement => {
    const input = el('input', { type: 'number', step: 'any', value: String(valueAt(tuning, path)), ariaLabel: label });
    input.dataset.path = path;
    input.oninput = () => input.classList.toggle('dirty', Number(input.value) !== valueAt(tuning, path));
    return input;
  };
  const msg = el('p', { role: 'status' });

  const collect = (): TuningPatch | null => {
    const patch: Record<string, unknown> = {};
    for (const input of Array.from(panel.querySelectorAll<HTMLInputElement>('input.dirty'))) {
      const value = Number(input.value), path = input.dataset.path!.split('.');
      if (input.value === '' || !Number.isFinite(value)) continue;
      let at = patch;
      for (const key of path.slice(0, -1)) at = (at[key] ??= {}) as Record<string, unknown>;
      at[path[path.length - 1]] = value;
    }
    return Object.keys(patch).length > 0 ? (patch as TuningPatch) : null;
  };

  const groups = new Map<string, HTMLElement[]>();
  for (const def of TUNING_FIELDS) {
    if (!groups.has(def.group)) groups.set(def.group, []);
    groups.get(def.group)!.push(el('label', {}, def.label, field(def.key, def.label)));
  }
  const table = el('table', {}, el('tr', {}, el('th'), ...FACILITY_TUNING_FIELDS.map((f) => el('th', { textContent: f.label }))));
  for (const kind of FACILITY_KINDS) {
    if (!CATALOG[kind].buildable && kind !== 'lobby') continue;
    table.append(el('tr', {}, el('th', { textContent: MODULE_NAMES[kind] }), ...FACILITY_TUNING_FIELDS.map((f) => el('td', {}, field(`facilities.${kind}.${f.key}`, `${MODULE_NAMES[kind]} ${f.label}`)))));
  }

  const store = (write: () => void, done: string) => {
    try { write(); msg.textContent = done; } catch { msg.textContent = 'This browser will not keep settings.'; }
  };
  panel.replaceChildren(
    el('div', { className: 'head' }, el('h2', { textContent: 'Tuning' }), el('button', { type: 'button', textContent: 'Close', onclick: close })),
    ...[...groups].flatMap(([name, rows]) => [el('h3', { textContent: name }), ...rows]),
    el('h3', { textContent: 'Modules' }),
    el('div', { className: 'grid' }, table),
    el('div', { className: 'acts' },
      el('button', { type: 'button', textContent: 'Apply to this tower', onclick: () => {
        const patch = collect();
        const err = patch && validateTuningPatch(patch);
        if (!patch) msg.textContent = 'Nothing changed.';
        else if (err) msg.textContent = err;
        else apply(patch);
      } }),
      el('button', { type: 'button', textContent: 'Use for new towers', onclick: () => store(() => localStorage.setItem(KEY, JSON.stringify(diffFromDefaults(tuning))), 'New towers will start with these numbers.') }),
      el('button', { type: 'button', textContent: 'Forget saved numbers', onclick: () => store(() => localStorage.removeItem(KEY), 'New towers will use the built-in numbers.') }),
    ),
    msg,
  );
}
