import { ApiError, DemoBackend, HttpBackend, type Approvals, type Backend, type Dashboard, type Fleet, type Period } from './api.js';
import { h, icon } from './dom.js';
import { baseProblem, isLocalHost, publishProblem } from './hosts.js';
import { applyLang, dayIn, getLang, setLang, t, tl, today, type Day } from './i18n.js';
import { expensesPage } from './pages/approvals.js';
import { empty } from './pages/common.js';
import { driverHomePage, driverIssuesPage, driverReportPage } from './pages/driver.js';
import { fleetPage } from './pages/fleet.js';
import { accidentPage, accidentsPage, documentsPage, driverAccidentNewPage, driverAccidentPage, driverAccidentsPage, integrationsPage } from './pages/fleetops.js';
import { homePage, tasksPage } from './pages/home.js';
import { loginPage, mustChangePage } from './pages/login.js';
import { contractsPage, issuesPage, reportsPage } from './pages/sections.js';
import { vehiclePage } from './pages/vehicle.js';
import { brand, can, refreshNav, runCommit, sections, shell, syncModal, toast, type App } from './shell.js';

/* ---------- الإعداد: وضع العرض (لقطة بيانات مصطنعة) أو وضع API ---------- */
declare global { interface Window { MASAR_CONFIG?: { mode?: unknown; apiBase?: unknown } } }
type Msg = { ar: string; en: string };
/**
 * الوضع يكتبه البناء صريحًا في config.js. إعداد مفقود أو ناقص خطأ إعداد يوقف الواجهة:
 * نسخة متصلة لا تتحول بصمت إلى عرض تجريبي لأن ملفًا لم يُحمَّل.
 */
function readConfig(): { backend: Backend } | { error: Msg } {
  const c = window.MASAR_CONFIG;
  const missing = { error: { ar: 'تعذّر تحميل إعداد الواجهة. أعد تحميل الصفحة، وإن تكرر فبلّغ الدعم.', en: 'The app configuration could not be loaded. Reload the page; if it happens again, contact support.' } };
  if (!c || typeof c !== 'object') return missing;
  if (c.mode === 'demo') return { backend: new DemoBackend('./demo-data.json') };
  if (c.mode !== 'api' || typeof c.apiBase !== 'string' || !c.apiBase.trim()) return missing;
  const base = c.apiBase.trim();
  // نسخة مبنية لخادم محلي أو بلا https لا تعمل من نطاق عام: لا تُرسل كلمة مرور إلى عنوان كهذا
  if (baseProblem(base) || (!isLocalHost(location.hostname) && publishProblem(base)))
    return { error: { ar: 'هذه النسخة مبنية لخادم تجربة محلي ولا تصلح للنشر. بلّغ الدعم.', en: 'This build points to a local test server and cannot be used here. Contact support.' } };
  return { backend: new HttpBackend(base) };
}
const root = document.getElementById('app')!;
const config = readConfig();

const baseTitle = () => t('مسار | MASAR by VIGIL', 'MASAR by VIGIL');
/** يعرض صفحة كاملة خارج هيكل التطبيق (الدخول، التحميل الأول، خطأ) */
function show(view: HTMLElement, title?: string) {
  document.querySelectorAll('.drawer-wrap, .sheet-wrap').forEach((e) => e.remove());
  root.replaceChildren(view);
  syncModal();
  document.title = title ? `${title} · ${baseTitle()}` : baseTitle();
}
function stateBox(msg: string, action: HTMLElement | null) {
  return h('div', { class: 'state-box', role: 'alert' }, icon('CircleAlert', { size: 22 }), h('p', {}, msg), action);
}

if ('error' in config) {
  // لا عرض تجريبي بديل ولا نموذج دخول: رسالة واحدة واضحة باللغتين
  const draw = () => { applyLang(); show(h('div', { class: 'login-main fatal' }, h('div', { class: 'login-top' }, brand(), h('button', { type: 'button', class: 'tb-btn', 'aria-label': t('English', 'العربية'), onclick: () => { setLang(getLang() === 'ar' ? 'en' : 'ar'); draw(); } }, getLang() === 'ar' ? 'EN' : 'ع')),
    stateBox(tl(config.error), h('button', { type: 'button', class: 'btn ghost sm', onclick: () => location.reload() }, t('إعادة التحميل', 'Reload')))), t('خطأ في الإعداد', 'Configuration error')); };
  draw();
} else start(config.backend);

function start(backend: Backend) {
  const isDemo = backend.mode === 'demo';

  let app: App | null = null;
  /** آخر فترة قبلها الخادم. فترة مطلوبة لا تصير هنا إلا بعد نجاح التحميل بها. */
  let period: Period | null = null;
  let prevPath = '';
  /** يوم اللقطة في العرض التجريبي. في وضع API يُحسب اليوم عند كل رسم (تبويب مفتوح بعد منتصف الليل). */
  let demoDay: Day | null = null;
  /** الصفحة التي يعود إليها المستخدم بعد الدخول (رابط مباشر، أو مكانه عند انتهاء الجلسة) */
  let resume: string | null = null;
  let notice: Msg | null = null;
  /** وقت آخر تحميل لكل مصدر تعتمد عليه عدّادات التنقل */
  let dashAt = 0, viewsAt = 0, approvalsAt = 0;
  const DASH_TTL = 60_000, VIEWS_TTL = 5 * 60_000;
  const key = (p: Period) => `${p.from}_${p.to}`;

  function go(hash: string) { if (location.hash === hash) void render(); else location.hash = hash; }
  window.addEventListener('hashchange', () => void render());

  function forget() { app = null; period = null; dashAt = viewsAt = approvalsAt = 0; }
  /** خروج بطلب المستخدم: يُلغى الرمز في الخادم */
  function signOut() { backend.logout(); forget(); resume = null; notice = null; go('#/login'); }
  const ENDED: Msg = { ar: 'انتهت الجلسة. سجّل الدخول من جديد.', en: 'Your session has ended. Sign in again.' };
  /** الجلسة لم تعد صالحة (401) أو انتهت لعدم النشاط: يعود المستخدم بعد الدخول إلى مكانه */
  function sessionEnded(why: Msg, revoke: boolean) {
    const at = location.hash;
    if (revoke) backend.logout(); else backend.dropSession();
    forget();
    if (at && !at.startsWith('#/login')) resume = at;
    notice = why;
    go('#/login');
  }

  /* ---------- مهلة عدم النشاط (وضع API): تبويب تُرك أو استُعيد بعد مدة لا يفتح الجلسة ---------- */
  const IDLE_MS = 30 * 60_000;
  const ACTIVE_KEY = 'masar-active';
  let touched = 0;
  function touch(force = false) {
    const now = Date.now();
    if (!force && now - touched < 15_000) return;
    touched = now; sessionStorage.setItem(ACTIVE_KEY, String(now));
  }
  /** يرجع true إذا أُنهيت الجلسة لعدم النشاط */
  function idleOut() {
    if (isDemo) return false;
    // انتهت مدة الرمز أو أُزيل والصفحة ما زالت معروضة: تُغلق البيانات الآن، لا عند أول انتقال
    if (!backend.hasSession()) { if (!app) return false; sessionEnded(ENDED, false); return true; }
    const at = Number(sessionStorage.getItem(ACTIVE_KEY));
    if (!at) { touch(true); return false; }
    if (Date.now() - at <= IDLE_MS) return false;
    sessionStorage.removeItem(ACTIVE_KEY);
    sessionEnded({ ar: 'انتهت الجلسة لعدم النشاط. سجّل الدخول من جديد.', en: 'You were signed out after a period of inactivity. Sign in again.' }, true);
    return true;
  }
  if (!isDemo) {
    // أول تفاعل بعد المهلة يُنهي الجلسة ولا يجددها
    for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => { if (!idleOut() && backend.hasSession()) touch(); }, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) idleOut(); });
    setInterval(idleOut, 30_000);
  }

  /** هيكل تحميل بنفس تكوين الصفحة، فلا يقفز المحتوى عند وصول البيانات. */
  function loading(a: App | null) {
    const bars = (n: number) => Array.from({ length: n }, () => h('i'));
    const body = h('div', { class: 'skel', role: 'status', 'aria-label': t('جارٍ التحميل', 'Loading') },
      h('i', { class: 'sk-t' }), h('div', { class: 'home-grid' }, h('div', { class: 'col' }, h('div', { class: 'panel-x' }, bars(3)), h('div', { class: 'panel-x' }, bars(4))), h('div', { class: 'panel-x' }, bars(7))));
    return a ? shell(a, location.hash, { title: t('جارٍ التحميل', 'Loading'), bare: true }, body) : h('div', { class: 'page' }, body);
  }
  function errorView(e: unknown) {
    const err = e instanceof ApiError ? e : new ApiError(0, 'ERR', 'حدث خطأ غير متوقع.', 'Unexpected error.');
    return stateBox(tl(err), h('button', { type: 'button', class: 'btn ghost sm', onclick: () => void render() }, t('إعادة المحاولة', 'Try again')));
  }
  /** حساب بكلمة مرور مؤقتة: الخادم يرفض كل شيء حتى تُغيَّر. صفحة واضحة بدل خطأ يتكرر. */
  function mustChange() {
    forget();
    show(mustChangePage({ serverUrl: backend.serverUrl, rerender: () => void render(), signOut }), t('غيّر كلمة المرور المؤقتة', 'Change your temporary password'));
  }

  /** ما يحمّله المسار: بياناته فقط. `build` يُستدعى بعد التأكد أن هذا الرسم ما زال الأحدث. */
  type Loaded = { dash?: Dashboard; fleet?: Fleet; ap?: Approvals | null; per?: Period; build: () => HTMLElement };

  async function staffRoute(a: App, api: Backend, path: string, query: URLSearchParams, want: Period | undefined): Promise<Loaded | string> {
    const owner = a.me.kind === 'OWNER';
    // اللوحة وملفات السيارات تشترطان vehicles.view في الخادم: لا تُطلبان لدور لا يملكها، ولا لمسار لا يعرضهما
    const fleetOk = can(a, 'vehicles.view');
    const m = /^#\/vehicles\/(\d+)$/.exec(path), ac = /^#\/accidents\/(\d+)$/.exec(path);
    if (fleetOk && (path === '#/dashboard' || path === '#/tasks')) {
      // مهمة «مصاريف بانتظار اعتمادك» جزء من الصفحة نفسها، فعددها يُحمَّل معها إن قدُم
      const [dash, ap] = await Promise.all([api.dashboard(want), owner && Date.now() - approvalsAt > DASH_TTL ? api.approvals() : null]);
      return { dash, ap, build: () => (path === '#/dashboard' ? homePage(a, dash) : tasksPage(a, dash)) };
    }
    if (fleetOk && path === '#/vehicles') {
      // بفترة معروفة يُطلبان معًا؛ بلا فترة (أول تحميل) تُؤخذ فترة اللوحة ثم تُطلب الملفات بها نفسها
      const [dash, f] = want ? await Promise.all([api.dashboard(want), api.vehicles(want)]) : [await api.dashboard(), null];
      const fleet = f ?? await api.vehicles({ from: dash.from, to: dash.to });
      return { dash, fleet, build: () => fleetPage(a, dash) };
    }
    if (fleetOk && m) {
      const id = Number(m[1]);
      const [v, ap, acc, docs] = await Promise.all([api.vehicle(id, want), owner ? api.approvals() : null,
        can(a, 'accidents.view') ? api.accidents(new URLSearchParams({ vehicle: String(id) })) : null, can(a, 'documents.view') ? api.vehicleDocuments(id) : null]);
      return { ap, per: { from: v.from, to: v.to }, build: () => vehiclePage(a, v, ap, acc, docs) };
    }
    if (path === '#/accidents' && can(a, 'accidents.view')) { const p = await api.accidents(query); return { build: () => accidentsPage(a, p) }; }
    if (ac && can(a, 'accidents.view')) { const x = await api.accident(Number(ac[1])); return { build: () => accidentPage(a, x) }; }
    if (path === '#/documents' && can(a, 'documents.view')) { const p = await api.documents(query); return { build: () => documentsPage(a, p) }; }
    if (path === '#/integrations' && can(a, 'integrations.view')) { const x = await api.integrations(); return { build: () => integrationsPage(a, x) }; }
    if (fleetOk && path === '#/contracts' && can(a, 'contracts.view')) { const fleet = await api.vehicles(want); return { fleet, build: () => contractsPage(a) }; }
    if (fleetOk && path === '#/issues' && (can(a, 'issues.view') || can(a, 'issues.manage'))) { const fleet = await api.vehicles(want); return { fleet, build: () => issuesPage(a) }; }
    if (fleetOk && (path === '#/expenses' || path === '#/approvals') && can(a, 'costs.view')) {
      const [dash, ap] = await Promise.all([api.dashboard(want), owner ? api.approvals() : null]);
      return { dash, ap, build: () => expensesPage(a, dash, ap) };
    }
    if (fleetOk && path === '#/reports' && can(a, 'reports.view') && can(a, 'costs.view')) { const dash = await api.dashboard(want); return { dash, build: () => reportsPage(a, dash) }; }
    // مسار غير معروف أو غير مسموح: أول قسم يستطيع الدور فتحه
    const first = sections(a)[0]?.hash;
    if (first && first !== path) return first;
    return { build: () => shell(a, path, { title: t('لا أقسام متاحة', 'No sections available') }, h('section', { class: 'panel-x' }, empty(t('دورك لا يملك صلاحية على أي قسم في هذه الواجهة. اطلب الصلاحية من مالك الحساب.', 'Your role has no access to any section in this app. Ask the account owner for access.'), 'Lock'))) };
  }

  async function driverRoute(a: App, api: Backend, path: string, query: URLSearchParams): Promise<Loaded | string> {
    const da = /^#\/driver\/accidents\/(\d+)$/.exec(path), acc = can(a, 'driver.accidents');
    if (da && acc) { const x = await api.accident(Number(da[1])); return { build: () => driverAccidentPage(a, x) }; }
    if (path === '#/driver/accidents' && acc) { const [d, p] = await Promise.all([api.driverHome(), api.accidents(query)]); return { build: () => driverAccidentsPage(a, p, d) }; }
    const d = await api.driverHome();
    if (path === '#/driver') return { build: () => driverHomePage(a, d) };
    if (path === '#/driver/report') return { build: () => driverReportPage(a, d) };
    if (path === '#/driver/issues') return { build: () => driverIssuesPage(a, d) };
    if (path === '#/driver/accidents/new' && acc) return { build: () => driverAccidentNewPage(a, d) };
    return '#/driver';
  }

  /**
   * عدّادات التنقل لا توقف الصفحة: تُحدَّث في الخلفية إذا قدُم مصدرها، ثم تُكتب في مكانها.
   * فشلها لا يُعرض (تبقى الأرقام السابقة)، إلا انتهاء الجلسة: يُغلق العرض فورًا.
   */
  let badgesBusy = false, badgesAgain = false;
  async function refreshBadges(a: App) {
    if (a.me.kind === 'DRIVER') return;
    // فترة أو جلسة تغيّرت أثناء تحديث سابق: ردوده لا تُقبل، فيُعاد التحديث بعده مرة واحدة
    if (badgesBusy) { badgesAgain = true; return; }
    const now = Date.now(), per = period ?? undefined, jobs: Promise<void>[] = [];
    const mine = (p: { from: Day; to: Day }) => app === a && (!period || key(period) === key(p));
    if (can(a, 'vehicles.view')) {
      if (now - dashAt > DASH_TTL) jobs.push(backend.dashboard(per).then((d) => {
        if (!mine(d) || dashAt > now) return;
        a.dash = d; dashAt = Date.now();
        if (!period) { period = { from: d.from, to: d.to }; a.period = period; }
      }));
      // عدّاد البلاغات من ملفات السيارات (أثقل طلب): مهلة أطول، ولمن يملك عرض البلاغات فقط
      if (can(a, 'issues.view') && now - viewsAt > VIEWS_TTL) jobs.push(backend.vehicles(per).then((f) => { if (mine(f) && viewsAt <= now) { a.views = f.items; viewsAt = Date.now(); } }));
    }
    if (a.me.kind === 'OWNER' && now - approvalsAt > DASH_TTL) jobs.push(backend.approvals().then((ap) => { if (app === a && approvalsAt <= now) { a.approvalsCount = ap.expensesTotal ?? ap.expenses.length; approvalsAt = Date.now(); } }));
    if (!jobs.length) return;
    badgesBusy = true;
    const done = await Promise.allSettled(jobs);
    badgesBusy = false;
    if (app === a && done.some((r) => r.status === 'rejected' && r.reason instanceof ApiError && r.reason.status === 401)) { badgesAgain = false; return sessionEnded(ENDED, false); }
    if (app === a) refreshNav(a);
    if (badgesAgain) { badgesAgain = false; if (app) void refreshBadges(app); }
  }

  let seq = 0;
  let ctrl: AbortController | null = null;
  /**
   * يرسم المسار الحالي. كل رسم جديد يلغي طلبات السابق، ولا يكتب رسمٌ متجاوَز أي حالة مشتركة ولا يبني صفحة.
   * `tryPeriod`: فترة يطلبها المستخدم؛ إن رُفضت يرجع الخطأ لنموذج الفترة ويبقى العرض والفترة السابقة.
   */
  async function render(tryPeriod?: Period): Promise<ApiError | void> {
    const my = ++seq;
    ctrl?.abort();
    ctrl = new AbortController();
    const api = backend.scoped(ctrl.signal);
    const live = () => my === seq;
    applyLang();
    const hash = location.hash || '#/login';
    const [path, qs] = hash.split('?');
    try {
      if (path === '#/login' || !backend.hasSession()) {
        if (backend.hasSession()) {
          const me = await api.me();
          if (!live()) return;
          if (me.user.mustChangePassword) return mustChange();
          const to = resume; resume = null;
          return go(to ?? (me.kind === 'DRIVER' ? '#/driver' : '#/dashboard'));
        }
        // انتهت مدة الرمز أو رفضه الخادم في طلب خلفي: نقول السبب بدل نموذج دخول مفاجئ
        if (app) return sessionEnded(ENDED, false);
        forget();
        if (path !== '#/login') { resume = hash; history.replaceState(null, '', '#/login'); }
        show(loginPage({ backend, isDemo, notice, rerender: () => void render(), onIn: () => { forget(); notice = null; touch(true); const to = resume; resume = null; go(to ?? '#/dashboard'); } }));
        return;
      }
      if (!app) {
        if (!root.firstElementChild || root.querySelector('.login')) show(loading(null));
        await api.ready();
        const me = await api.me();
        if (!live()) return;
        if (me.user.mustChangePassword) return mustChange();
        if (backend.generatedAt && !demoDay) { const at = await backend.generatedAt(); if (!live()) return; demoDay = dayIn(at); }
        dashAt = viewsAt = approvalsAt = 0;
        app = { backend, isDemo, demoCompany: !isDemo && me.company.isDemo === true, me, today: demoDay ?? today(), period, dash: null, views: null, approvalsCount: null, query: new URLSearchParams(), go, rerender: () => void render(),
          setPeriod: async (p) => { const r = await render(p); if (r instanceof ApiError) throw r; },
          invalidate: () => { dashAt = viewsAt = approvalsAt = 0; },
          logout: signOut };
      }
      const a = app;
      const query = new URLSearchParams(qs ?? '');
      if (!root.querySelector('.app')) show(loading(a));
      else root.querySelector('.page')?.setAttribute('aria-busy', 'true');

      const got = a.me.kind === 'DRIVER' ? await driverRoute(a, api, path, query) : await staffRoute(a, api, path, query, tryPeriod ?? period ?? undefined);
      if (!live()) return;
      if (typeof got === 'string') return go(got);

      // من هنا لا يوجد انتظار: الحالة المشتركة تُكتب ثم تُبنى الصفحة ثم تُعرض، كلها لهذا الرسم وحده
      const now = Date.now();
      const per = got.dash ? { from: got.dash.from, to: got.dash.to } : got.fleet ? { from: got.fleet.from, to: got.fleet.to } : got.per ?? null;
      if (per) {
        // فترة تغيّرت دون أن يحمّل هذا المسار اللوحة أو الملفات: المخزّن منهما لفترة أخرى، فيُطلب من جديد
        if (period && key(period) !== key(per)) { if (!got.dash) dashAt = 0; if (!got.fleet) viewsAt = 0; }
        period = per; a.period = per;
      }
      if (got.dash) { a.dash = got.dash; dashAt = now; }
      if (got.fleet) { a.views = got.fleet.items; viewsAt = now; }
      if (got.ap) { a.approvalsCount = got.ap.expensesTotal ?? got.ap.expenses.length; approvalsAt = now; }
      // الرابط الحالي لا نسخة بداية التحميل: البحث والفلاتر قد تتغير دون رسم جديد أثناء الانتظار
      a.query = new URLSearchParams(location.hash.split('?')[1] ?? '');
      a.today = demoDay ?? today();
      const view = got.build();

      const samePage = prevPath === path;
      if (!samePage) document.querySelectorAll('.drawer-wrap, .sheet-wrap').forEach((e) => e.remove());
      const y = scrollY;
      root.replaceChildren(view);
      syncModal();
      const title = view.getAttribute('data-title');
      document.title = title ? `${title} · ${baseTitle()}` : baseTitle();
      runCommit(view);
      if (!samePage) { view.querySelector('.page')?.classList.add('enter'); scrollTo(0, 0); document.getElementById('main')?.focus({ preventScroll: true }); }
      else scrollTo(0, y);
      prevPath = path;
      void refreshBadges(a);
    } catch (e) {
      if (!live()) return;
      if (e instanceof ApiError && e.status === 401) return sessionEnded(ENDED, false);
      if (e instanceof ApiError && e.code === 'MUST_CHANGE_PASSWORD') return mustChange();
      // فترة مرفوضة: لا تُخزَّن. العرض الحالي والفترة السابقة يبقيان، والخطأ يظهر عند نموذج الفترة.
      if (tryPeriod && e instanceof ApiError && root.querySelector('.app .page')) {
        if (prevPath === path) { root.querySelector('.page')?.removeAttribute('aria-busy'); return e; }
        // طلب الفترة ألغى انتقالًا لم يكتمل: المعروض صفحة أخرى، فتُحمَّل الصفحة المطلوبة بآخر فترة مقبولة
        toast(tl(e), 'bad');
        return render();
      }
      const title = t('تعذّر العرض', 'Could not load');
      show(app ? shell(app, location.hash, { title }, errorView(e)) : h('div', { class: 'pad' }, errorView(e)), title);
    }
  }
  if (!idleOut()) void render();
}
