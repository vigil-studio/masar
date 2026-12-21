import type { Backend, Dashboard, Me, Period } from './api.js';
import { h, icon, svg, type Child } from './dom.js';
import { getLang, prose, setLang, t, tl, period as fmtPeriod } from './i18n.js';
import type { IconName } from './icons.js';

export type App = {
  backend: Backend;
  isDemo: boolean;
  me: Me;
  period: Period | null;
  /** آخر لوحة محمّلة: للتنبيهات والعدّاد في الشريط العلوي */
  dash: Dashboard | null;
  approvalsCount: number | null;
  go: (hash: string) => void;
  rerender: () => void;
  setPeriod: (p: Period) => void;
  logout: () => void;
};

/* ---------- علامة مسار: طريق منحنٍ داخل مربع برتقالي ---------- */
export function mark(size = 28) {
  return svg('svg', { width: size, height: size, viewBox: '0 0 32 32', class: 'mark', 'aria-hidden': 'true' },
    svg('rect', { width: 32, height: 32, rx: 7, fill: '#FF4A1C' }),
    svg('path', { d: 'M9 25c0-6 14-5 14-11.5S16 7 16 7', fill: 'none', stroke: '#F2EEE3', 'stroke-width': 2.6, 'stroke-linecap': 'round' }),
    svg('circle', { cx: 16, cy: 7, r: 2.6, fill: '#0B0B0D' }),
    svg('circle', { cx: 9, cy: 25, r: 2.2, fill: '#F2EEE3' }));
}
export function brand(light = true) {
  return h('div', { class: `brand ${light ? 'on-dark' : ''}` }, mark(30),
    h('div', { class: 'brand-words' }, h('b', {}, t('مسار', 'MASAR')), h('span', {}, 'by VIGIL')));
}

/* ---------- رسم سيارة جانبي (توضيحي، ليس صورة السيارة الفعلية) ---------- */
export function carSide(opts: { cls?: string } = {}) {
  const ink = 'var(--ink)';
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

/* ---------- التنقل ---------- */
type NavItem = { hash: string; ar: string; en: string; icon: IconName; count?: number | null };
function groups(app: App): { ar: string; en: string; items: NavItem[] }[] {
  const k = app.me.kind;
  if (k === 'DRIVER') return [{ ar: 'المندوب', en: 'Driver', items: [
    { hash: '#/driver', ar: 'سيارتي', en: 'My car', icon: 'CarFront' },
    { hash: '#/driver/report', ar: 'بلاغ جديد', en: 'New report', icon: 'Wrench' },
    { hash: '#/driver/issues', ar: 'بلاغاتي', en: 'My reports', icon: 'History' },
  ] }];
  const g = [{ ar: 'التشغيل', en: 'Operations', items: [
    { hash: '#/dashboard', ar: 'لوحة الأسطول', en: 'Fleet overview', icon: 'LayoutDashboard' as IconName },
    { hash: '#/vehicles', ar: 'السيارات', en: 'Vehicles', icon: 'Car' as IconName },
  ] }];
  if (k === 'OWNER') g.push({ ar: 'المال', en: 'Money', items: [{ hash: '#/approvals', ar: 'الاعتمادات', en: 'Approvals', icon: 'ClipboardCheck', count: app.approvalsCount } as NavItem] });
  return g;
}
function isActive(item: string, current: string) {
  return current === item || (item === '#/vehicles' && current.startsWith('#/vehicles/'));
}
export function initials(name: string) {
  const w = name.replace(/\(.*?\)/g, '').trim().split(/\s+/);
  return (w[0]?.[0] ?? '') + (w[1]?.[0] ?? '');
}

export function demoTag() {
  return h('span', { class: 'demo-tag', role: 'note', title: t('هذا العرض غير متصل بالخادم: لا يحفظ شيئًا.', 'This demo is not connected to the server: nothing is saved.') },
    h('i', { 'aria-hidden': 'true' }), t('نسخة تجريبية — بيانات مصطنعة', 'Demo — synthetic data'));
}

function langToggle(app: App, cls = 'tb-btn') {
  return h('button', { type: 'button', class: cls, onclick: () => { setLang(getLang() === 'ar' ? 'en' : 'ar'); app.rerender(); }, 'aria-label': t('English', 'العربية') },
    icon('Languages'), h('span', {}, getLang() === 'ar' ? 'EN' : 'ع'));
}

function sidebar(app: App, current: string) {
  return h('aside', { class: 'side', 'aria-label': t('القائمة الرئيسية', 'Main menu') },
    h('div', { class: 'side-top' }, brand(true), h('div', { class: 'workspace' }, tl({ ar: app.me.company.name, en: app.me.company.nameEn }))),
    h('nav', { class: 'side-nav' }, groups(app).map((g) => h('div', { class: 'nav-group' },
      h('div', { class: 'nav-title' }, tl(g)),
      g.items.map((i) => h('a', { href: i.hash, class: 'nav-item', 'aria-current': isActive(i.hash, current) ? 'page' : undefined },
        icon(i.icon), h('span', {}, tl(i)), i.count ? h('em', { class: 'nav-count' }, String(i.count)) : null))))),
    h('div', { class: 'side-foot' },
      h('div', { class: 'account' },
        h('span', { class: 'avatar', 'aria-hidden': 'true' }, initials(app.me.user.name)),
        h('div', {}, h('b', {}, app.me.user.name), h('small', {}, tl(app.me.roleName)))),
      h('div', { class: 'foot-actions' },
        langToggle(app, 'side-btn'),
        h('button', { type: 'button', class: 'side-btn', onclick: app.logout }, icon('LogOut', { cls: 'flip' }), h('span', {}, t('خروج', 'Sign out'))))));
}

/* ---------- لوحة التنبيهات ---------- */
function bell(app: App) {
  const alerts = app.dash?.alerts ?? [];
  const pending = app.me.kind === 'OWNER' ? app.approvalsCount ?? 0 : 0;
  const total = alerts.length + (pending ? 1 : 0);
  const pop = h('div', { class: 'popover', role: 'dialog', 'aria-label': t('التنبيهات', 'Alerts'), hidden: true },
    h('div', { class: 'pop-head' }, t('التنبيهات', 'Alerts')),
    total === 0 ? h('p', { class: 'muted pad-s' }, t('لا شيء الآن', 'Nothing right now')) : h('ul', { class: 'pop-list' },
      pending ? h('li', {}, h('a', { href: '#/approvals' }, h('i', { class: 'sev high' }), t(`${pending} بانتظار اعتمادك`, `${pending} awaiting your approval`))) : null,
      alerts.map((a) => h('li', {}, h('a', { href: a.vehicleId ? `#/vehicles/${a.vehicleId}` : '#/dashboard' }, h('i', { class: `sev ${a.severity}` }), prose(tl(a)))))));
  const btn = h('button', { type: 'button', class: 'tb-btn icon-only', 'aria-label': t(`التنبيهات (${total})`, `Alerts (${total})`), 'aria-expanded': 'false',
    onclick: (e: Event) => {
      e.stopPropagation();
      const open = pop.hidden; pop.hidden = !open; btn.setAttribute('aria-expanded', String(open));
      if (open) { const close = (ev: Event) => { if (!pop.contains(ev.target as Node)) { pop.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', close); } }; setTimeout(() => document.addEventListener('click', close)); }
    } }, icon('Bell'), total ? h('em', { class: 'dot-count' }, String(total)) : null);
  return h('div', { class: 'bell' }, btn, pop);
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

function search(app: App) {
  const input = h('input', { type: 'search', placeholder: t('ابحث برقم السيارة أو اللوحة أو المندوب', 'Search car, plate or driver'), 'aria-label': t('بحث في السيارات', 'Search vehicles'),
    value: sessionStorage.getItem('masar-q') ?? '' }) as HTMLInputElement;
  return h('form', { class: 'search', role: 'search', onsubmit: (e: Event) => { e.preventDefault(); sessionStorage.setItem('masar-q', input.value.trim()); if (location.hash === '#/vehicles') app.rerender(); else app.go('#/vehicles'); } },
    icon('Search'), input);
}

export function shell(app: App, current: string, page: { title: string; sub?: Child; period?: boolean; actions?: Child }, ...content: Child[]) {
  const staff = app.me.kind !== 'DRIVER';
  const top = h('header', { class: 'topbar' },
    h('div', { class: 'tb-title' }, h('h1', {}, page.title), page.sub ? h('p', {}, page.sub) : null),
    h('div', { class: 'tb-tools' },
      page.period ? periodControl(app) : null,
      staff ? search(app) : null,
      app.isDemo ? demoTag() : null,
      staff ? bell(app) : null,
      langToggle(app)));
  const mobileTop = h('header', { class: 'm-top' }, mark(26), h('b', {}, page.title), h('div', { class: 'm-top-end' }, staff ? bell(app) : null),
    app.isDemo ? h('div', { class: 'm-demo' }, demoTag()) : null);
  return h('div', { class: `app ${staff ? 'staff' : 'driver'}` },
    h('a', { class: 'skip', href: '#main', onclick: (e: Event) => { e.preventDefault(); document.getElementById('main')?.focus(); } }, t('تخطَّ إلى المحتوى', 'Skip to content')),
    h('div', { class: 'side-col' }, sidebar(app, current)),
    h('div', { class: 'main-col' },
      mobileTop, top,
      h('main', { id: 'main', tabindex: '-1', class: 'page' }, page.actions ? h('div', { class: 'page-actions' }, page.actions) : null, content)),
    tabbar(app, current));
}

/* ---------- شريط الجوال السفلي حسب الدور ---------- */
function tabbar(app: App, current: string) {
  const items: NavItem[] = groups(app).flatMap((g) => g.items);
  const acct = h('button', { type: 'button', class: 'tab', onclick: () => sheet(app) }, icon('UserRound'), h('span', {}, t('الحساب', 'Account')));
  return h('nav', { class: 'tabbar', 'aria-label': t('التنقل', 'Navigation') },
    items.map((i) => h('a', { href: i.hash, class: 'tab', 'aria-current': isActive(i.hash, current) ? 'page' : undefined }, icon(i.icon), h('span', {}, tl(i)), i.count ? h('em', { class: 'nav-count' }, String(i.count)) : null)),
    acct);
}
function sheet(app: App) {
  const close = () => { wrap.classList.remove('open'); setTimeout(() => wrap.remove(), 180); };
  const wrap = h('div', { class: 'sheet-wrap', onclick: (e: Event) => { if (e.target === wrap) close(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('الحساب', 'Account') },
      h('div', { class: 'account' }, h('span', { class: 'avatar' }, initials(app.me.user.name)), h('div', {}, h('b', {}, app.me.user.name), h('small', {}, tl(app.me.roleName), ' · ', tl({ ar: app.me.company.name, en: app.me.company.nameEn })))),
      h('button', { type: 'button', class: 'sheet-row', onclick: () => { close(); setLang(getLang() === 'ar' ? 'en' : 'ar'); app.rerender(); } }, icon('Languages'), t('English', 'العربية')),
      h('button', { type: 'button', class: 'sheet-row', onclick: () => { close(); app.logout(); } }, icon('LogOut', { cls: 'flip' }), t('خروج', 'Sign out')),
      h('button', { type: 'button', class: 'sheet-row muted', onclick: close }, icon('X'), t('إغلاق', 'Close'))));
  document.body.append(wrap);
  requestAnimationFrame(() => wrap.classList.add('open'));
  (wrap.querySelector('.sheet-row') as HTMLElement)?.focus();
  wrap.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Escape') close(); });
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
