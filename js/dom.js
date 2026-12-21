import { ICONS } from './icons.js';
export function h(tag, attrs = {}, ...children) {
    const el = document.createElement(tag);
    setAttrs(el, attrs);
    append(el, children);
    return el;
}
function setAttrs(el, attrs) {
    for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false)
            continue;
        if (typeof v === 'function')
            el.addEventListener(k.replace(/^on/, ''), v);
        // style عبر CSSOM: سياسة CSP (style-src 'self') تمنع سمة style النصية ولا تمنع CSSOM
        else if (k === 'style')
            el.style.cssText = String(v);
        else if (v === true)
            el.setAttribute(k, '');
        else
            el.setAttribute(k, String(v));
    }
}
export function append(el, children) {
    const add = (c) => {
        if (c === null || c === undefined || c === false)
            return;
        if (Array.isArray(c))
            c.forEach(add);
        else
            el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    };
    children.forEach(add);
}
const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...children) {
    const el = document.createElementNS(SVG, tag);
    setAttrs(el, attrs);
    children.forEach((c) => el.append(c));
    return el;
}
/** أيقونة Lucide. الأيقونات الاتجاهية تنعكس في RTL عبر الصنف flip. */
export function icon(name, opts = {}) {
    const s = opts.size ?? 18;
    const el = svg('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: `ic ${opts.cls ?? ''}`, 'aria-hidden': opts.label ? undefined : 'true', role: opts.label ? 'img' : undefined, 'aria-label': opts.label });
    for (const [tag, a] of ICONS[name])
        el.append(svg(tag, a));
    return el;
}
export const qs = (sel, root = document) => root.querySelector(sel);
