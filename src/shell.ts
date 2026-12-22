import type { Backend, Dashboard, Me, Period, VehicleView } from './api.js';
import { h, icon, svg, type Child } from './dom.js';
import { getLang, setLang, t, tl, period as fmtPeriod } from './i18n.js';
import type { IconName } from './icons.js';

export type App = {
  backend: Backend;
  isDemo: boolean;
  me: Me;
  period: Period | null;
  /** آخر لوحة محمّلة للفترة الحالية */
  dash: Dashboard | null;
  /** ملفات السيارات للفترة الحالية (للعقود والبلاغات والعدّادات). تُحمّل مرة لكل فترة. */
  views: VehicleView[] | null;
  approvalsCount: number | null;
  query: URLSearchParams;
  go: (hash: string) => void;
  rerender: () => void;
  setPeriod: (p: Period) => void;
  logout: () => void;
};

export const can = (app: App, perm: string) => app.me.perms.includes(perm);

/* ---------- علامة مسار ---------- */
export function mark(size = 28) {
  return svg('svg', { width: size, height: size, viewBox: '0 0 32 32', class: 'mark', 'aria-hidden': 'true' },
    svg('rect', { width: 32, height: 32, rx: 7, fill: '#FF4A1C' }),
    svg('path', { d: 'M9 25c0-6 14-5 14-11.5S16 7 16 7', fill: 'none', stroke: '#F2EEE3', 'stroke-width': 2.6, 'stroke-linecap': 'round' }),
    svg('circle', { cx: 16, cy: 7, r: 2.6, fill: '#0B0B0D' }),
    svg('circle', { cx: 9, cy: 25, r: 2.2, fill: '#F2EEE3' }));
}
export function brand(light = true) {
  return h('div', { class: `brand ${light ? 'on-dark' : ''}` }, mark(28),
    h('div', { class: 'brand-words' }, h('b', {}, t('مسار', 'MASAR')), h('span', {}, 'by VIGIL')));
}

/* ---------- رسم سيارة جانبي (توضيحي) ---------- */
export function carSide(opts: { cls?: string } = {}) {
  const ink = 'var(--car-ink, var(--ink))';
  return svg('svg', { viewBox: '0 0 360 132', class: `car-side ${opts.cls ?? ''}`, role: 'img', 'aria-label': t('رسم توضيحي لسيارة صغيرة', 'Illustration of a small car') },
    svg('ellipse', { cx: 182, cy: 120, rx: 160, ry: 6, fill: 'rgba(11,11,13,.08)' }),
    svg('path', { d: 'M28 96c0-14 6-22 22-26l44-10c16-20 34-34 66-36h62c26 0 44 12 62 34l30 6c14 3 22 12 22 26v10c0 5-4 8-8 8H36c-5 0-8-3-8-8z', fill: 'var(--car-body)', stroke: ink, 'stroke-width': 3, 'stroke-linejoin': 'round' }),
    svg('path', { d: 'M108 60c14-17 30-28 54-29h22v29z', fill: 'var(--glass)', stroke: ink, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }),
    svg('path', { d: 'M196 31h26c20 0 34 10 48 29h-74z', fill: 'var(--glass)', stroke: ink, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }),
    svg('path', { d: 'M190 62v46M92 74h210', stroke: ink, 'stroke-width': 2, opacity: .35 }),
    svg('path', { d: 'M40 84h30M300 76h22', stroke: '#FF4A1C', 'stroke-width': 4, 'stroke-linecap': 'round' }),
    ...[92, 270].flatMap((cx) => [
      svg('circle', { cx, cy: 106, r: 22, fill: ink }),
      svg('circle', { cx, cy: 106, r: 10, fill: 'var(--car-hub)' }),
      svg('circle', { cx, cy: 106, r: 3.5, fill: ink }),
    ]));
}

/* ---------- الأقسام ---------- */
type Section = { hash: string; ar: string; en: string; icon: IconName; count?: number };
export type Counts = { fleet: number; contracts: number; issues: number; expenses: number };

export function counts(app: App): Counts {
  const d = app.dash;
  const fleet = d ? d.vehicles.filter((v) => v.custody?.status === 'RETURN_REQUESTED').length : 0;
  const contracts = d ? d.alerts.filter((a) => a.kind === 'CONTRACT_END').length : 0;
  const issues = (app.views ?? []).reduce((n, v) => n + (v.issues ?? []).filter((i) => i.stage.kind === 'OPEN' || i.stage.kind === 'WORKING').length, 0);
  const expenses = app.me.kind === 'OWNER' ? app.approvalsCount ?? 0 : 0;
  return { fleet, contracts, issues, expenses };
}

export function sections(app: App): Section[] {
  if (app.me.kind === 'DRIVER') return [
    { hash: '#/driver', ar: 'سيارتي', en: 'My car', icon: 'CarFront' },
    { hash: '#/driver/report', ar: 'بلاغ جديد', en: 'New report', icon: 'Wrench' },
    { hash: '#/driver/issues', ar: 'بلاغاتي', en: 'My reports', icon: 'History' },
  ];
  const c = counts(app);
  const s: (Section | false)[] = [
    { hash: '#/dashboard', ar: 'الرئيسية', en: 'Home', icon: 'House' },
    can(app, 'vehicles.view') && { hash: '#/vehicles', ar: 'الأسطول', en: 'Fleet', icon: 'Car', count: c.fleet },
    can(app, 'contracts.view') && { hash: '#/contracts', ar: 'العقود', en: 'Contracts', icon: 'FileText', count: c.contracts },
    (can(app, 'issues.view') || can(app, 'issues.manage')) && { hash: '#/issues', ar: 'البلاغات', en: 'Issues', icon: 'Wrench', count: c.issues },
    can(app, 'costs.view') && { hash: '#/expenses', ar: 'المصاريف', en: 'Expenses', icon: 'Receipt', count: c.expenses },
    can(app, 'reports.view') && can(app, 'costs.view') && { hash: '#/reports', ar: 'التقارير', en: 'Reports', icon: 'ChartColumn' },
  ];
  return s.filter(Boolean) as Section[];
}
function isActive(item: string, current: string) {
  const path = current.split('?')[0];
  return path === item || (item === '#/vehicles' && path.startsWith('#/vehicles/')) || (item === '#/expenses' && path === '#/approvals') || (item === '#/dashboard' && path === '#/tasks');
}
export function initials(name: string) {
  const w = name.replace(/\(.*?\)/g, '').trim().split(/\s+/);
  return (w[0]?.[0] ?? '') + (w[1]?.[0] ?? '');
}

export function demoTag() {
  return h('span', { class: 'demo-tag', role: 'note', title: t('هذا العرض غير متصل بالخادم: لا يحفظ شيئًا.', 'This demo is not connected to the server: nothing is saved.') },
    h('i', { 'aria-hidden': 'true' }), t('نسخة تجريبية — بيانات مصطنعة', 'Demo — synthetic data'));
}

function switchLang(app: App) { setLang(getLang() === 'ar' ? 'en' : 'ar'); app.rerender(); }

/* ---------- قائمة الحساب ---------- */
function accountMenu(app: App, up = false) {
  const menu = h('div', { class: 'menu', role: 'menu', hidden: true },
    h('div', { class: 'menu-who' }, h('b', {}, app.me.user.name), h('small', {}, tl(app.me.roleName), ' · ', tl({ ar: app.me.company.name, en: app.me.company.nameEn }))),
    h('button', { type: 'button', role: 'menuitem', class: 'menu-row', onclick: () => switchLang(app) }, icon('Languages'), t('English', 'العربية')),
    h('button', { type: 'button', role: 'menuitem', class: 'menu-row', onclick: app.logout }, icon('LogOut', { cls: 'flip' }), t('خروج', 'Sign out')));
  const btn = h('button', { type: 'button', class: 'acct-btn', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': t('الحساب', 'Account'),
    onclick: (e: Event) => {
      e.stopPropagation();
      const open = menu.hidden; menu.hidden = !open; btn.setAttribute('aria-expanded', String(open));
      if (open) {
        (menu.querySelector('.menu-row') as HTMLElement)?.focus();
        const close = (ev: Event) => {
          if (ev instanceof KeyboardEvent && ev.key !== 'Escape') return;
          if (!(ev instanceof KeyboardEvent) && menu.contains(ev.target as Node)) return;
          menu.hidden = true; btn.setAttribute('aria-expanded', 'false');
          document.removeEventListener('click', close); document.removeEventListener('keydown', close);
        };
        setTimeout(() => { document.addEventListener('click', close); document.addEventListener('keydown', close); });
      }
    } }, h('span', { class: 'avatar', 'aria-hidden': 'true' }, initials(app.me.user.name)),
      up ? h('span', { class: 'acct-who' }, h('b', {}, app.me.user.name), h('small', {}, tl(app.me.roleName))) : null, icon('ChevronDown', { size: 15 }));
  return h('div', { class: `acct ${up ? 'up' : ''}` }, btn, menu);
}

export function periodControl(app: App) {
  const avail = app.backend.periods();
  const cur = app.period;
  if (!cur) return null;
  if (avail) {
    return h('div', { class: 'seg', role: 'group', 'aria-label': t('الفترة', 'Period') },
      avail.map((p) => h('button', { type: 'button', 'aria-pressed': p.from === cur.from ? 'true' : 'false', onclick: () => app.setPeriod(p) }, fmtPeriod(p))));
  }
  const f = h('input', { type: 'date', value: cur.from, 'aria-label': t('من', 'From') }) as HTMLInputElement;
  const to = h('input', { type: 'date', value: cur.to, 'aria-label': t('إلى', 'To') }) as HTMLInputElement;
  return h('form', { class: 'seg dates', onsubmit: (e: Event) => { e.preventDefault(); if (f.value && to.value && f.value <= to.value) app.setPeriod({ from: f.value, to: to.value }); } },
    icon('CalendarDays'), f, h('span', { 'aria-hidden': 'true' }, '–'), to, h('button', { type: 'submit' }, t('تطبيق', 'Apply')));
}

/**
 * الهيكل: إطار عاجي هادئ (قائمة جانبية بأسماء واضحة على الكمبيوتر، وشريط علوي + شريط سفلي على الجوال)،
 * وورقة عمل فاتحة تحمل المحتوى. البرتقالي للبيانات والتحديد والإجراء فقط.
 */
export function shell(app: App, current: string, page: { title: string; sub?: string; hideTitle?: boolean; period?: boolean; back?: { href: string; label: string }; head?: Child; wide?: boolean }, ...content: Child[]) {
  const staff = app.me.kind !== 'DRIVER';
  const secs = sections(app);
  const home = staff ? '#/dashboard' : '#/driver';
  const ws = tl({ ar: app.me.company.name, en: app.me.company.nameEn });
  const side = staff ? h('aside', { class: 'side', 'aria-label': t('التنقل الرئيسي', 'Main navigation') },
    h('a', { href: home, class: 'side-brand', 'aria-label': t('مسار — الرئيسية', 'MASAR — home') }, brand(false)),
    h('div', { class: 'side-ws' }, h('span', {}, ws), app.isDemo ? demoTag() : null),
    h('nav', { class: 'bar-nav', 'aria-label': t('الأقسام', 'Sections') },
      secs.map((s) => h('a', { href: s.hash, class: 'bar-link', 'aria-current': isActive(s.hash, current) ? 'page' : undefined },
        icon(s.icon, { size: 17 }), h('span', {}, tl(s)),
        s.count ? h('em', { class: 'count', 'aria-label': t(`${s.count} يحتاج إجراء`, `${s.count} need action`) }, String(s.count)) : null))),
    h('div', { class: 'side-foot' },
      h('button', { type: 'button', class: 'side-lang', onclick: () => switchLang(app) }, icon('Languages', { size: 16 }), h('span', {}, t('English', 'العربية'))),
      accountMenu(app, true))) : null;

  const top = h('header', { class: 'mtop' },
    h('a', { href: home, class: 'side-brand', 'aria-label': t('مسار — الرئيسية', 'MASAR — home') }, brand(false)),
    h('div', { class: 'mtop-tools' },
      app.isDemo ? h('span', { class: 'demo-dot', role: 'note', title: t('نسخة تجريبية — بيانات مصطنعة', 'Demo — synthetic data') }, h('i', { 'aria-hidden': 'true' }), t('تجريبي', 'Demo')) : null,
      h('button', { type: 'button', class: 'tb-btn', onclick: () => switchLang(app), 'aria-label': t('English', 'العربية') }, getLang() === 'ar' ? 'EN' : 'ع'),
      accountMenu(app)));

  const head = h('div', { class: 'phead' },
    h('div', { class: 'phead-t' },
      page.back ? h('a', { class: 'back', href: page.back.href }, icon('ArrowLeft', { size: 15, cls: 'flip' }), page.back.label) : null,
      h('h1', { class: page.hideTitle ? 'sr-only' : undefined }, page.title), page.sub ? h('p', { class: 'phead-sub' }, page.sub) : null),
    h('div', { class: 'phead-tools' }, page.head ?? null, page.period ? periodControl(app) : null));

  return h('div', { class: `app ${staff ? 'staff' : 'driver'}` },
    h('a', { class: 'skip', href: '#main', onclick: (e: Event) => { e.preventDefault(); document.getElementById('main')?.focus(); } }, t('تخطَّ إلى المحتوى', 'Skip to content')),
    side, top,
    h('div', { class: 'stage' },
      h('main', { id: 'main', tabindex: '-1', class: `page ${page.wide ? 'wide' : ''}` }, head, content)),
    tabbar(app, current, secs));
}

/* ---------- شريط الجوال السفلي ---------- */
function tabbar(app: App, current: string, secs: Section[]) {
  const main = secs.length > 5 ? secs.slice(0, 4) : secs;
  const rest = secs.length > 5 ? secs.slice(4) : [];
  const more = h('button', { type: 'button', class: 'tab', onclick: () => sheet(app, rest, current), 'aria-current': rest.some((s) => isActive(s.hash, current)) ? 'page' : undefined },
    icon('Ellipsis'), h('span', {}, t('المزيد', 'More')), rest.some((s) => s.count) ? h('em', { class: 'count' }, String(rest.reduce((n, s) => n + (s.count ?? 0), 0))) : null);
  return h('nav', { class: 'tabbar', 'aria-label': t('التنقل', 'Navigation') },
    main.map((i) => h('a', { href: i.hash, class: 'tab', 'aria-current': isActive(i.hash, current) ? 'page' : undefined }, icon(i.icon), h('span', {}, tl(i)), i.count ? h('em', { class: 'count' }, String(i.count)) : null)),
    rest.length ? more : null);
}
function sheet(app: App, rest: Section[], current: string) {
  const close = () => { wrap.classList.remove('open'); setTimeout(() => wrap.remove(), 200); };
  const wrap = h('div', { class: 'sheet-wrap', onclick: (e: Event) => { if (e.target === wrap) close(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('المزيد', 'More') },
      h('div', { class: 'account' }, h('span', { class: 'avatar' }, initials(app.me.user.name)), h('div', {}, h('b', {}, app.me.user.name), h('small', {}, tl(app.me.roleName)))),
      rest.map((s) => h('a', { href: s.hash, class: 'sheet-row', onclick: close, 'aria-current': isActive(s.hash, current) ? 'page' : undefined }, icon(s.icon), tl(s), s.count ? h('em', { class: 'count' }, String(s.count)) : null)),
      h('button', { type: 'button', class: 'sheet-row', onclick: () => { close(); switchLang(app); } }, icon('Languages'), t('English', 'العربية')),
      h('button', { type: 'button', class: 'sheet-row', onclick: () => { close(); app.logout(); } }, icon('LogOut', { cls: 'flip' }), t('خروج', 'Sign out')),
      h('button', { type: 'button', class: 'sheet-row muted', onclick: close }, icon('X'), t('إغلاق', 'Close'))));
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  (wrap.querySelector('.sheet-row') as HTMLElement)?.focus();
  wrap.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Escape') close(); });
}

/* ---------- لوحة جانبية منزلقة (ملخص سريع) ---------- */
export function drawer(label: string, body: Child, onClose?: () => void) {
  document.querySelector('.drawer-wrap')?.remove();
  const prev = document.activeElement as HTMLElement | null;
  const close = () => { wrap.classList.remove('open'); setTimeout(() => wrap.remove(), 220); onClose?.(); prev?.focus?.(); };
  const panel = h('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabindex: '-1' },
    h('button', { type: 'button', class: 'drawer-x', onclick: close, 'aria-label': t('إغلاق', 'Close') }, icon('X')), body);
  const wrap = h('div', { class: 'drawer-wrap', onclick: (e: Event) => { if (e.target === wrap) close(); } }, panel);
  wrap.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Escape') close(); });
  document.body.append(wrap);
  requestAnimationFrame(() => { wrap.classList.add('open'); panel.focus(); });
  return { close, panel };
}

/** رسالة قصيرة لإجراء يحتاج النسخة المتصلة */
export function needsServer() {
  return t('يحتاج النسخة المتصلة بالخادم. لم يُحفظ شيء.', 'Needs the connected version. Nothing was saved.');
}
export function toast(msg: string, kind: 'info' | 'ok' | 'bad' = 'info') {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: `toast ${kind}`, role: kind === 'bad' ? 'alert' : 'status' }, icon(kind === 'ok' ? 'CircleCheck' : kind === 'bad' ? 'CircleAlert' : 'Info'), h('span', {}, msg));
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 250); }, 3600);
}
