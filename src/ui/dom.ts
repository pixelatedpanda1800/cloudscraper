export const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

type Child = Node | string;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export function press(button: HTMLElement, on: boolean): void {
  button.setAttribute('aria-pressed', String(on));
}

/** A labelled row of buttons where one is always chosen. */
export function choice<T extends string | number>(label: string, options: [T, string][], chosen: T, pick: (value: T) => void): { node: HTMLElement; set: (value: T) => void } {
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
