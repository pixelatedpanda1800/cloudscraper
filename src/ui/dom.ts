export const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

type Child = Node | string | null | boolean;
const real = (c: Child): c is Node | string => c !== null && typeof c !== 'boolean';
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(real));
  return node;
}

export function press(button: HTMLElement, on: boolean): void {
  button.setAttribute('aria-pressed', String(on));
}

/** A labelled row of buttons where one is always chosen. */
export function choice<T extends string | number>(label: string, options: readonly (readonly [T, string])[], chosen: T, pick: (value: T) => void): { node: HTMLElement; set: (value: T) => void } {
  const buttons = new Map<T, HTMLButtonElement>();
  const set = (value: T) => buttons.forEach((b, v) => press(b, v === value));
  const node = el('fieldset', {}, el('legend', {}, label));
  for (const [value, text] of options) {
    const b = el('button', { type: 'button', textContent: text, onclick: () => { set(value); pick(value); } });
    buttons.set(value, b);
    node.append(b);
  }
  set(chosen);
  return { node, set };
}

/** A button that can be found again after its panel is rebuilt. */
export function act(key: string, label: string, onclick: () => void, o: { className?: string; disabled?: boolean; on?: boolean; title?: string } = {}): HTMLButtonElement {
  const b = el('button', { type: 'button', textContent: label, onclick, className: o.className ?? '', disabled: o.disabled ?? false, title: o.title ?? '' });
  b.dataset.key = key;
  if (o.on !== undefined) press(b, o.on);
  return b;
}

/** Rebuild a panel only when what it shows has changed. Keyboard focus and
 *  scroll position go back to where they were. */
const drawn = new WeakMap<HTMLElement, string>();
export function redraw(panel: HTMLElement, data: unknown, build: () => Child[]): void {
  const now = JSON.stringify(data);
  if (drawn.get(panel) === now) return;
  drawn.set(panel, now);
  const at = document.activeElement, key = at instanceof HTMLElement && panel.contains(at) ? at.dataset.key : undefined, scroll = panel.scrollTop;
  panel.replaceChildren(...build().filter(real));
  panel.scrollTop = scroll;
  if (key) panel.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`)?.focus();
}
