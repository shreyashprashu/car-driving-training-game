/** tiny DOM helper: h('button.big', { onclick }, 'Text', child) */
export type Kid = Node | string | number | null | undefined | false | Kid[];
export function h(sel: string, a?: Record<string, unknown> | null, ...kids: Kid[]): HTMLElement { const [tag, ...cls] = sel.split('.'), e = document.createElement(tag || 'div'); if (cls.length) e.className = cls.join(' '); if (a) for (const k in a) { const v = a[k]; if (v === null || v === undefined || v === false) continue; if (k === 'html') e.innerHTML = String(v); else if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener); else if (k === 'style') e.style.cssText = String(v); else e.setAttribute(k, v === true ? '' : String(v)); } add(e, kids); return e; }
const add = (e: Node, k: Kid): void => { if (Array.isArray(k)) for (const x of k) add(e, x); else if (k !== null && k !== undefined && k !== false) e.appendChild(k instanceof Node ? k : document.createTextNode(String(k))); };
/** write only when something changed */
export const setText = (e: HTMLElement & { _t?: string }, t: string) => { if (e._t !== t) { e._t = t; e.textContent = t; } };
export const setClass = (e: Element & { _c?: Record<string, boolean> }, c: string, on: boolean) => { const m = (e._c ??= {}); if (m[c] !== on) { m[c] = on; e.classList.toggle(c, on); } };
export const setVar = (e: HTMLElement & { _v?: Record<string, number> }, k: string, v: number, d = 3) => { const q = +v.toFixed(d), m = (e._v ??= {}); if (m[k] !== q) { m[k] = q; e.style.setProperty(k, String(q)); } };
