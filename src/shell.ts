import type { Backend, Dashboard, Me, Period, VehicleView } from './api.js';
import { h, icon, svg, type Child } from './dom.js';
import { getLang, setLang, t, tl, period as fmtPeriod } from './i18n.js';
import type { IconName } from './icons.js';

export type App = {
  backend: Backend;
  isDemo: boolean;
  me: Me;
  /** اليوم بتوقيت الرياض (يوم اللقطة في العرض) */
  today: string;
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
export function brand() {
  return h('div', { class: 'brand' }, mark(28),
    h('div', { class: 'brand-words' }, h('b', {}, t('مسار', 'MASAR')), h('span', {}, 'by VIGIL')));
}

/* ---------- الأقسام ---------- */
type Section = { hash: string; ar: string; en: string; icon: IconName; count?: number };
export type Counts = { accidents: number; documents: number; fleet: number; contracts: number; issues: number; expenses: number };

export function counts(app: App): Counts {
  const d = app.dash;
  const fleet = d ? d.vehicles.filter((v) => v.custody?.status === 'RETURN_REQUESTED').length : 0;
  const contracts = d ? d.alerts.filter((a) => a.kind === 'CONTRACT_END').length : 0;
  const issues = (app.views ?? []).reduce((n, v) => n + (v.issues ?? []).filter((i) => i.stage.kind === 'OPEN' || i.stage.kind === 'WORKING').length, 0);
  const expenses = app.me.kind === 'OWNER' ? app.approvalsCount ?? 0 : 0;
  const docs = d?.attention?.documents;
  return { fleet, contracts, issues, expenses, accidents: d?.attention?.accidents ?? 0, documents: docs ? docs.expired + docs.expiring : 0 };
}

export function sections(app: App): Section[] {
  if (app.me.kind === 'DRIVER') return [
    { hash: '#/driver', ar: 'سيارتي', en: 'My car', icon: 'CarFront' },
    { hash: '#/driver/report', ar: 'بلاغ جديد', en: 'New report', icon: 'Wrench' },
    { hash: '#/driver/issues', ar: 'بلاغاتي', en: 'My reports', icon: 'History' },
    ...(can(app, 'driver.accidents') ? [{ hash: '#/driver/accidents', ar: 'حوادثي', en: 'Accidents', icon: 'TriangleAlert' as IconName }] : []),
  ];
  const c = counts(app);
  const s: (Section | false)[] = [
    { hash: '#/dashboard', ar: 'الرئيسية', en: 'Home', icon: 'House' },
    can(app, 'vehicles.view') && { hash: '#/vehicles', ar: 'الأسطول', en: 'Fleet', icon: 'Car', count: c.fleet },
    can(app, 'contracts.view') && { hash: '#/contracts', ar: 'العقود', en: 'Contracts', icon: 'FileText', count: c.contracts },
    (can(app, 'issues.view') || can(app, 'issues.manage')) && { hash: '#/issues', ar: 'البلاغات', en: 'Issues', icon: 'Wrench', count: c.issues },
    can(app, 'accidents.view') && { hash: '#/accidents', ar: 'الحوادث', en: 'Accidents', icon: 'TriangleAlert', count: c.accidents },
    can(app, 'costs.view') && { hash: '#/expenses', ar: 'المصاريف', en: 'Expenses', icon: 'Receipt', count: c.expenses },
    can(app, 'reports.view') && can(app, 'costs.view') && { hash: '#/reports', ar: 'التقارير', en: 'Reports', icon: 'ChartColumn' },
    can(app, 'documents.view') && { hash: '#/documents', ar: 'الوثائق', en: 'Documents', icon: 'FolderOpen', count: c.documents },
    can(app, 'integrations.view') && { hash: '#/integrations', ar: 'الربط', en: 'Integrations', icon: 'Cable' },
  ];
  return s.filter(Boolean) as Section[];
}
function isActive(item: string, current: string) {
  const path = current.split('?')[0];
  return path === item || (['#/vehicles', '#/accidents', '#/driver/accidents'].includes(item) && path.startsWith(item + '/')) || (item === '#/expenses' && path === '#/approvals') || (item === '#/dashboard' && path === '#/tasks');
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
function accountMenu(app: App) {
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
      h('span', { class: 'acct-who' }, tl(app.me.roleName)), icon('ChevronDown', { size: 14 }));
  return h('div', { class: 'acct' }, btn, menu);
}

export function periodControl(app: App) {
  const avail = app.backend.periods();
  const cur = app.period;
  if (!cur) return null;
  if (avail) {
    return h('div', { class: 'period' }, icon('CalendarDays', { size: 16 }), h('div', { class: 'seg', role: 'group', 'aria-label': t('فترة التكلفة', 'Cost period') },
      avail.map((p) => h('button', { type: 'button', 'aria-pressed': p.from === cur.from ? 'true' : 'false', onclick: () => app.setPeriod(p) }, fmtPeriod(p)))));
  }
  const field = (label: string, value: string) => { const i = h('input', { type: 'date', value, required: true, 'aria-describedby': 'per-err' }) as HTMLInputElement; return { i, el: h('label', { class: 'dfield' }, h('span', {}, label), i) }; };
  const from = field(t('من', 'From'), cur.from), to = field(t('إلى', 'To'), cur.to);
  const err = h('p', { class: 'ferr', id: 'per-err', role: 'alert' });
  return h('form', { class: 'period-form', novalidate: true, onsubmit: (e: Event) => {
    e.preventDefault();
    const bad = !from.i.value || !to.i.value ? t('اختر تاريخ البداية والنهاية.', 'Choose both dates.') : from.i.value > to.i.value ? t('تاريخ النهاية قبل البداية.', 'The end date is before the start.') : '';
    err.textContent = bad; to.i.setAttribute('aria-invalid', String(!!bad));
    if (bad) to.i.focus(); else app.setPeriod({ from: from.i.value, to: to.i.value });
  } }, from.el, to.el, h('button', { type: 'submit', class: 'btn sm' }, t('تطبيق', 'Apply')), err);
}

/** رابط الرجوع داخل الصفحة: يظهر على الجوال فقط، وعلى الكمبيوتر مكانه الشريط العلوي. */
export const backLink = (b: { href: string; label: string }) => h('a', { class: 'back', href: b.href }, icon('ArrowLeft', { size: 15, cls: 'flip' }), b.label);

/**
 * الهيكل: تنقل جانبي هادئ، وشريط علوي مختصر بأماكن ثابتة (المسار أولًا، ثم اللغة والحساب)، ثم المحتوى.
 * على الجوال: شريط علوي وشريط سفلي. `bare` للصفحات التي ترسم رأسها بنفسها (ملف السيارة).
 */
export function shell(app: App, current: string, page: { title: string; sub?: string; cls?: string; bare?: boolean; hideTitle?: boolean; period?: boolean; back?: { href: string; label: string }; head?: Child; wide?: boolean }, ...content: Child[]) {
  const staff = app.me.kind !== 'DRIVER';
  const secs = sections(app);
  const home = staff ? '#/dashboard' : '#/driver';
  const logo = () => h('a', { href: home, class: 'side-brand', 'aria-label': t('مسار — الرئيسية', 'MASAR — home') }, brand());
  const side = staff ? h('aside', { class: 'side', 'aria-label': t('التنقل الرئيسي', 'Main navigation') },
    logo(),
    h('nav', { class: 'bar-nav', 'aria-label': t('الأقسام', 'Sections') },
      secs.map((s) => h('a', { href: s.hash, class: 'bar-link', 'aria-current': isActive(s.hash, current) ? 'page' : undefined },
        icon(s.icon, { size: 16 }), h('span', {}, tl(s)),
        s.count ? h('em', { class: 'count', 'aria-label': t(`${s.count} يحتاج إجراء`, `${s.count} need action`) }, String(s.count)) : null))),
    h('p', { class: 'side-ws' }, tl({ ar: app.me.company.name, en: app.me.company.nameEn }))) : null;

  const section = secs.find((s) => isActive(s.hash, current));
  const top = h('header', { class: 'top' },
    h('div', { class: 'top-brand' }, logo()),
    h('nav', { class: 'crumbs', 'aria-label': t('المسار', 'Breadcrumb') },
      // ملف السيارة يحمل عنوانه في رأسه: الشريط العلوي رابط رجوع فقط
      page.bare && page.back ? h('a', { href: page.back.href, class: 'crumb-back' }, icon('ArrowLeft', { size: 15, cls: 'flip' }), page.back.label) : [
        page.back ? [h('a', { href: page.back.href }, page.back.label), h('span', { class: 'sep', 'aria-hidden': 'true' }, '/')] : null,
        h('span', { 'aria-current': 'page' }, page.back || !section ? page.title : tl(section))]),
    h('div', { class: 'top-tools' },
      app.isDemo ? [demoTag(), h('span', { class: 'demo-dot', role: 'note' }, t('تجريبي', 'Demo'))] : null,
      h('button', { type: 'button', class: 'tb-btn', onclick: () => switchLang(app), 'aria-label': t('English', 'العربية') }, getLang() === 'ar' ? 'EN' : 'ع'),
      accountMenu(app)));

  const back = page.back ? backLink(page.back) : null;
  const head = page.bare ? null : h('div', { class: 'phead' },
    h('div', { class: 'phead-t' }, back,
      h('h1', { class: page.hideTitle ? 'sr-only' : undefined }, page.title), page.sub ? h('p', { class: 'phead-sub' }, page.sub) : null),
    h('div', { class: 'phead-tools' }, page.head ?? null, page.period ? periodControl(app) : null));

  return h('div', { class: `app ${staff ? 'staff' : 'driver'}` },
    h('a', { class: 'skip', href: '#main', onclick: (e: Event) => { e.preventDefault(); document.getElementById('main')?.focus(); } }, t('تخطَّ إلى المحتوى', 'Skip to content')),
    side,
    h('div', { class: 'stage' }, top,
      h('main', { id: 'main', tabindex: '-1', class: `page ${page.wide ? 'wide' : ''} ${page.cls ?? ''}` }, head, content)),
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
  const esc = (e: KeyboardEvent) => { if (!wrap.isConnected) document.removeEventListener('keydown', esc); else if (e.key === 'Escape') close(); };
  const close = () => { document.removeEventListener('keydown', esc); wrap.classList.remove('open'); setTimeout(() => wrap.remove(), 220); onClose?.(); prev?.focus?.(); };
  const panel = h('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabindex: '-1' },
    h('button', { type: 'button', class: 'drawer-x', onclick: close, 'aria-label': t('إغلاق', 'Close') }, icon('X')), body);
  const wrap = h('div', { class: 'drawer-wrap', onclick: (e: Event) => { if (e.target === wrap) close(); } }, panel);
  // على المستند: يعمل Escape حتى قبل وصول التركيز إلى اللوحة
  document.addEventListener('keydown', esc);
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
