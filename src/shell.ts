import { ApiError, type Backend, type Dashboard, type Me, type Period, type VehicleView } from './api.js';
import { h, icon, svg, type Child } from './dom.js';
import { getLang, isDay, setLang, t, tl, period as fmtPeriod, type Day } from './i18n.js';
import type { IconName } from './icons.js';

export type App = {
  backend: Backend;
  /** العرض التجريبي غير المتصل: لقطة للقراءة فقط، وكل إجراء يُقال إنه لم يُحفظ */
  isDemo: boolean;
  /** متصل بالخادم، والخادم نفسه يقول إن الشركة تجريبية (بياناتها مصطنعة) */
  demoCompany: boolean;
  me: Me;
  /** اليوم بتوقيت الرياض (يوم اللقطة في العرض) */
  today: Day;
  /** آخر فترة قبلها الخادم. لا تتغير إلا بعد نجاح التحميل بها. */
  period: Period | null;
  /** آخر لوحة محمّلة للفترة الحالية. تُجدَّد عند فتح صفحاتها، وفي الخلفية لعدّادات التنقل. */
  dash: Dashboard | null;
  /** ملفات السيارات للفترة الحالية (للعقود والبلاغات والعدّادات). طلب واحد، يُجدَّد عند فتح الأسطول والعقود والبلاغات. */
  views: VehicleView[] | null;
  /** عدد المصاريف المعلّقة الكلي في الخادم (للمالك) */
  approvalsCount: number | null;
  query: URLSearchParams;
  go: (hash: string) => void;
  rerender: () => void;
  /** يطلب فترة جديدة. يُرفض بخطأ الخادم إن لم تُقبل، وتبقى الفترة السابقة كما هي. */
  setPeriod: (p: Period) => Promise<void>;
  /** بعد أي حفظ: العدّادات والقوائم المخزّنة تُعتبر قديمة وتُطلب من جديد */
  invalidate: () => void;
  logout: () => void;
};

export const can = (app: App, perm: string) => app.me.perms.includes(perm);

/**
 * يحدّث الرابط دون إعادة رسم (تبويب، فلتر، بحث). لا يكتب إلا إذا كان المستخدم ما زال على الصفحة نفسها:
 * صفحة قديمة ما زالت معروضة أثناء تحميل صفحة أخرى لا تستبدل رابط الصفحة الجديدة.
 */
export function replaceUrl(paths: string | string[], hash: string) {
  const here = (location.hash || '#/login').split('?')[0];
  if (!(Array.isArray(paths) ? paths : [paths]).includes(here)) return false;
  history.replaceState(null, '', hash);
  return true;
}

/* ---------- ما يُنفَّذ بعد عرض الصفحة فعلًا ---------- */
const commits = new WeakMap<HTMLElement, () => void>();
/** بناء الصفحة لا يلمس الرابط ولا يفتح شيئًا فوقها: ما يحتاج ذلك يُسجَّل هنا ويُنفَّذ بعد عرضها فقط. */
export function afterCommit(view: HTMLElement, fn: () => void) { commits.set(view, fn); }
export function runCommit(view: HTMLElement) { commits.get(view)?.(); commits.delete(view); }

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
  // اللوحة وملفات السيارات في الخادم تشترط vehicles.view. دور بلا هذه الصلاحية يرى ما يستطيع فتحه فقط (الحوادث، الوثائق، الربط).
  const fleet = can(app, 'vehicles.view');
  const s: (Section | false)[] = [
    fleet && { hash: '#/dashboard', ar: 'الرئيسية', en: 'Home', icon: 'House' },
    fleet && { hash: '#/vehicles', ar: 'الأسطول', en: 'Fleet', icon: 'Car', count: c.fleet },
    fleet && can(app, 'contracts.view') && { hash: '#/contracts', ar: 'العقود', en: 'Contracts', icon: 'FileText', count: c.contracts },
    fleet && (can(app, 'issues.view') || can(app, 'issues.manage')) && { hash: '#/issues', ar: 'البلاغات', en: 'Issues', icon: 'Wrench', count: c.issues },
    can(app, 'accidents.view') && { hash: '#/accidents', ar: 'الحوادث', en: 'Accidents', icon: 'TriangleAlert', count: c.accidents },
    fleet && can(app, 'costs.view') && { hash: '#/expenses', ar: 'المصاريف', en: 'Expenses', icon: 'Receipt', count: c.expenses },
    fleet && can(app, 'reports.view') && can(app, 'costs.view') && { hash: '#/reports', ar: 'التقارير', en: 'Reports', icon: 'ChartColumn' },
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
/** متصل بالخادم لكن الخادم يعلن أن الشركة تجريبية: نقول إن البيانات مصطنعة، ولا نقول إنه غير متصل. */
export function demoCompanyTag() {
  return h('span', { class: 'demo-tag', role: 'note', title: t('هذه شركة تجريبية في الخادم: بياناتها مصطنعة، وما تحفظه يُحفظ فيها.', 'This is a demo company on the server: its data is synthetic, and what you save is saved there.') },
    h('i', { 'aria-hidden': 'true' }), t('شركة تجريبية — بيانات مصطنعة', 'Demo company — synthetic data'));
}

/* ---------- نافذة فوق الصفحة ---------- */
/** ما خلف اللوحة الجانبية أو قائمة «المزيد» لا يستقبل التركيز ولا يُقرأ حتى تُغلق (aria-modal وحدها لا تمنع Tab). */
export function syncModal() {
  const open = !!document.querySelector('.drawer-wrap:not(.closing), .sheet-wrap:not(.closing)');
  document.querySelector('.app')?.toggleAttribute('inert', open);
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
          // التركيز يعود للزر إذا كان داخل القائمة عند إغلاقها، فلا يضيع في الصفحة
          const back = ev instanceof KeyboardEvent || menu.contains(document.activeElement);
          menu.hidden = true; btn.setAttribute('aria-expanded', 'false');
          document.removeEventListener('click', close); document.removeEventListener('keydown', close);
          if (back) btn.focus();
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
  const refused = (e: unknown) => (e instanceof ApiError ? tl(e) : t('تعذّر تطبيق الفترة.', 'Could not apply the period.'));
  if (avail) {
    return h('div', { class: 'period' }, icon('CalendarDays', { size: 16 }), h('div', { class: 'seg', role: 'group', 'aria-label': t('فترة التكلفة', 'Cost period') },
      avail.map((p) => h('button', { type: 'button', 'aria-pressed': p.from === cur.from ? 'true' : 'false', onclick: () => { app.setPeriod(p).catch((e) => toast(refused(e), 'bad')); } }, fmtPeriod(p)))));
  }
  const field = (label: string, value: string) => { const i = h('input', { type: 'date', value, required: true, min: '2000-01-01', max: '2099-12-31', 'aria-describedby': 'per-err' }) as HTMLInputElement; return { i, el: h('label', { class: 'dfield' }, h('span', {}, label), i) }; };
  const from = field(t('من', 'From'), cur.from), to = field(t('إلى', 'To'), cur.to);
  const err = h('p', { class: 'ferr', id: 'per-err', role: 'alert' });
  const btn = h('button', { type: 'submit', class: 'btn sm' }, t('تطبيق', 'Apply')) as HTMLButtonElement;
  return h('form', { class: 'period-form', novalidate: true, onsubmit: (e: Event) => {
    e.preventDefault();
    if (btn.disabled) return;
    const f = from.i.value, x = to.i.value;
    // المتصفح يقبل سنة من خمس خانات في حقل التاريخ؛ الخادم لا يقبلها، فنرفضها هنا عند الحقل
    const wrong = !f || !x ? from.i : !isDay(f) ? from.i : !isDay(x) ? to.i : f > x ? to.i : null;
    const bad = !f || !x ? t('اختر تاريخ البداية والنهاية.', 'Choose both dates.') : !isDay(f) || !isDay(x) ? t('تاريخ غير صحيح. اكتب السنة بأربعة أرقام.', 'Invalid date. Use a four-digit year.') : f > x ? t('تاريخ النهاية قبل البداية.', 'The end date is before the start.') : '';
    err.textContent = bad;
    for (const i of [from.i, to.i]) i.setAttribute('aria-invalid', String(i === wrong));
    if (wrong || !isDay(f) || !isDay(x)) { wrong?.focus(); return; }
    btn.disabled = true;
    // الفترة لا تُعتمد إلا بعد قبول الخادم لها. إن رفضها يبقى العرض والفترة السابقة، والخطأ هنا عند الحقل.
    app.setPeriod({ from: f, to: x }).catch((e2) => { err.textContent = refused(e2); to.i.setAttribute('aria-invalid', 'true'); to.i.focus(); }).finally(() => { btn.disabled = false; });
  } }, from.el, to.el, btn, err);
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
      secs.map((s) => h('a', { href: s.hash, class: 'bar-link', 'data-sec': s.hash, 'aria-current': isActive(s.hash, current) ? 'page' : undefined },
        icon(s.icon, { size: 16 }), h('span', {}, tl(s)), s.count ? countEl(s.count) : null))),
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
      app.isDemo ? [demoTag(), h('span', { class: 'demo-dot', role: 'note' }, t('تجريبي', 'Demo'))]
        : app.demoCompany ? [demoCompanyTag(), h('span', { class: 'demo-dot', role: 'note' }, t('شركة تجريبية', 'Demo company'))] : null,
      h('button', { type: 'button', class: 'tb-btn', onclick: () => switchLang(app), 'aria-label': t('English', 'العربية') }, getLang() === 'ar' ? 'EN' : 'ع'),
      accountMenu(app)));

  const back = page.back ? backLink(page.back) : null;
  const head = page.bare ? null : h('div', { class: 'phead' },
    h('div', { class: 'phead-t' }, back,
      h('h1', { class: page.hideTitle ? 'sr-only' : undefined }, page.title), page.sub ? h('p', { class: 'phead-sub' }, page.sub) : null),
    h('div', { class: 'phead-tools' }, page.head ?? null, page.period ? periodControl(app) : null));

  return h('div', { class: `app ${staff ? 'staff' : 'driver'}`, 'data-title': page.title },
    h('a', { class: 'skip', href: '#main', onclick: (e: Event) => { e.preventDefault(); document.getElementById('main')?.focus(); } }, t('تخطَّ إلى المحتوى', 'Skip to content')),
    side,
    h('div', { class: 'stage' }, top,
      h('main', { id: 'main', tabindex: '-1', class: `page ${page.wide ? 'wide' : ''} ${page.cls ?? ''}` }, head, content)),
    tabbar(app, current, secs));
}

/* ---------- عدّادات التنقل ---------- */
const countEl = (n: number) => h('em', { class: 'count', 'aria-label': t(`${n} يحتاج إجراء`, `${n} need action`) }, String(n));
function setCount(el: Element, n: number) {
  const old = el.querySelector(':scope > em.count');
  if (!n) old?.remove(); else if (old) old.replaceWith(countEl(n)); else el.append(countEl(n));
}
/** الأقسام التي تنزل تحت «المزيد» في شريط الجوال */
const overflowOf = (secs: Section[]) => (secs.length > 5 ? secs.slice(4) : []);
/** يحدّث أرقام التنقل في مكانها بعد وصول بيانات أحدث، دون إعادة رسم الصفحة ولا تحريك التركيز. */
export function refreshNav(app: App) {
  if (app.me.kind === 'DRIVER') return;
  const secs = sections(app);
  const by = new Map(secs.map((s) => [s.hash, s.count ?? 0]));
  document.querySelectorAll('.app [data-sec]').forEach((el) => setCount(el, by.get(el.getAttribute('data-sec')!) ?? 0));
  const more = document.querySelector('.app .tab[data-more]');
  if (more) setCount(more, overflowOf(secs).reduce((n, s) => n + (s.count ?? 0), 0));
}

/* ---------- شريط الجوال السفلي ---------- */
function tabbar(app: App, current: string, secs: Section[]) {
  const rest = overflowOf(secs);
  const main = rest.length ? secs.slice(0, 4) : secs;
  const total = rest.reduce((n, s) => n + (s.count ?? 0), 0);
  const more = h('button', { type: 'button', class: 'tab', 'data-more': true, onclick: () => sheet(app, rest, current), 'aria-haspopup': 'dialog', 'aria-current': rest.some((s) => isActive(s.hash, current)) ? 'page' : undefined },
    icon('Ellipsis'), h('span', {}, t('المزيد', 'More')), total ? countEl(total) : null);
  return h('nav', { class: 'tabbar', 'aria-label': t('التنقل', 'Navigation') },
    main.map((i) => h('a', { href: i.hash, class: 'tab', 'data-sec': i.hash, 'aria-current': isActive(i.hash, current) ? 'page' : undefined }, icon(i.icon), h('span', {}, tl(i)), i.count ? countEl(i.count) : null)),
    rest.length ? more : null);
}
function sheet(app: App, rest: Section[], current: string) {
  const prev = document.activeElement as HTMLElement | null;
  // refocus=false حين يغادر المستخدم الصفحة أو يعيد رسمها: الزر القديم لن يبقى
  const close = (refocus = true) => { wrap.classList.add('closing'); wrap.classList.remove('open'); setTimeout(() => wrap.remove(), 200); syncModal(); if (refocus && prev?.isConnected) prev.focus(); };
  const wrap = h('div', { class: 'sheet-wrap', onclick: (e: Event) => { if (e.target === wrap) close(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('المزيد', 'More') },
      h('div', { class: 'account' }, h('span', { class: 'avatar' }, initials(app.me.user.name)), h('div', {}, h('b', {}, app.me.user.name), h('small', {}, tl(app.me.roleName)))),
      rest.map((s) => h('a', { href: s.hash, class: 'sheet-row', onclick: () => close(false), 'aria-current': isActive(s.hash, current) ? 'page' : undefined }, icon(s.icon), tl(s), s.count ? countEl(s.count) : null)),
      h('button', { type: 'button', class: 'sheet-row', onclick: () => { close(false); switchLang(app); } }, icon('Languages'), t('English', 'العربية')),
      h('button', { type: 'button', class: 'sheet-row', onclick: () => { close(false); app.logout(); } }, icon('LogOut', { cls: 'flip' }), t('خروج', 'Sign out')),
      h('button', { type: 'button', class: 'sheet-row muted', onclick: () => close() }, icon('X'), t('إغلاق', 'Close'))));
  document.body.append(wrap);
  syncModal();
  requestAnimationFrame(() => wrap.classList.add('open'));
  (wrap.querySelector('.sheet-row') as HTMLElement)?.focus();
  wrap.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Escape') close(); });
}

/* ---------- لوحة جانبية منزلقة (ملخص سريع) ---------- */
export function drawer(label: string, body: Child, onClose?: () => void) {
  document.querySelector('.drawer-wrap')?.remove();
  const prev = document.activeElement as HTMLElement | null;
  const esc = (e: KeyboardEvent) => { if (!wrap.isConnected) document.removeEventListener('keydown', esc); else if (e.key === 'Escape') close(); };
  const close = () => { document.removeEventListener('keydown', esc); wrap.classList.add('closing'); wrap.classList.remove('open'); setTimeout(() => wrap.remove(), 220); syncModal(); onClose?.(); if (prev?.isConnected) prev.focus(); };
  const panel = h('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabindex: '-1' },
    h('button', { type: 'button', class: 'drawer-x', onclick: close, 'aria-label': t('إغلاق', 'Close') }, icon('X')), body);
  const wrap = h('div', { class: 'drawer-wrap', onclick: (e: Event) => { if (e.target === wrap) close(); } }, panel);
  // على المستند: يعمل Escape حتى قبل وصول التركيز إلى اللوحة
  document.addEventListener('keydown', esc);
  document.body.append(wrap);
  syncModal();
  requestAnimationFrame(() => { wrap.classList.add('open'); panel.focus(); });
  return { close, panel };
}

/** رسالة قصيرة لإجراء يحتاج النسخة المتصلة. للعرض التجريبي فقط: في وضع API لا تُقال أبدًا. */
export function needsServer() {
  return t('يحتاج النسخة المتصلة بالخادم. لم يُحفظ شيء.', 'Needs the connected version. Nothing was saved.');
}
/**
 * إجراء موجود في المنصة الكاملة ولم يُنقل بعد إلى واجهة API (لا توجد له نقطة في الخادم).
 * في النسخة المتصلة نقول ذلك بوضوح ونوجّه للمنصة الكاملة، بدل نموذج يبدو حيًا ثم لا يحفظ.
 */
export function inFullPlatform(app: App, ar: string, en: string) {
  const url = app.backend.serverUrl;
  return h('p', { class: 'fo-warn inapp', role: 'note' }, icon('Info', { size: 16 }), h('span', {}, t(ar, en), ' ',
    url ? [h('a', { class: 'link', href: url, target: '_blank', rel: 'noopener noreferrer' }, t('افتح المنصة الكاملة', 'Open the full platform')), '.'] : null));
}
export function toast(msg: string, kind: 'info' | 'ok' | 'bad' = 'info') {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: `toast ${kind}`, role: kind === 'bad' ? 'alert' : 'status' }, icon(kind === 'ok' ? 'CircleCheck' : kind === 'bad' ? 'CircleAlert' : 'Info'), h('span', {}, msg));
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 250); }, 3600);
}
