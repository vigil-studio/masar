import { ICONS, type IconName } from './icons.js';

/** بناء DOM آمن: النصوص دائمًا textContent، لا innerHTML لأي بيانات. */
export type Child = Node | string | number | null | undefined | false | Child[];
type Attr = string | number | boolean | ((e: Event) => void) | undefined | null;

export function h(tag: string, attrs: Record<string, Attr> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  setAttrs(el, attrs);
  append(el, children);
  return el;
}
function setAttrs(el: Element, attrs: Record<string, Attr>) {
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v as EventListener);
    // style عبر CSSOM: سياسة CSP (style-src 'self') تمنع سمة style النصية ولا تمنع CSSOM
    else if (k === 'style') (el as HTMLElement).style.cssText = String(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
}
export function append(el: Element, children: Child[]) {
  const add = (c: Child) => {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  children.forEach(add);
}

const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag: string, attrs: Record<string, Attr> = {}, ...children: Element[]): SVGElement {
  const el = document.createElementNS(SVG, tag);
  setAttrs(el, attrs);
  children.forEach((c) => el.append(c));
  return el as SVGElement;
}
/** أيقونة Lucide. الأيقونات الاتجاهية تنعكس في RTL عبر الصنف flip. */
export function icon(name: IconName, opts: { size?: number; cls?: string; label?: string } = {}): SVGElement {
  const s = opts.size ?? 18;
  const el = svg('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: `ic ${opts.cls ?? ''}`, 'aria-hidden': opts.label ? undefined : 'true', role: opts.label ? 'img' : undefined, 'aria-label': opts.label });
  for (const [tag, a] of ICONS[name]) el.append(svg(tag, a as Record<string, Attr>));
  return el;
}
export const qs = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T | null;
