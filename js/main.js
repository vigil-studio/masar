import { ApiError, DemoBackend, HttpBackend } from './api.js';
import { h, icon } from './dom.js';
import { applyLang, t, tl } from './i18n.js';
import { expensesPage } from './pages/approvals.js';
import { driverHomePage, driverIssuesPage, driverReportPage } from './pages/driver.js';
import { fleetPage } from './pages/fleet.js';
import { accidentPage, accidentsPage, documentsPage, driverAccidentNewPage, driverAccidentPage, driverAccidentsPage, integrationsPage } from './pages/fleetops.js';
import { homePage, tasksPage } from './pages/home.js';
import { loginPage } from './pages/login.js';
import { contractsPage, issuesPage, reportsPage } from './pages/sections.js';
import { vehiclePage } from './pages/vehicle.js';
import { can, shell } from './shell.js';
const API_BASE = (window.MASAR_CONFIG?.apiBase ?? '').trim();
const backend = API_BASE ? new HttpBackend(API_BASE) : new DemoBackend('./demo-data.json');
const isDemo = backend.mode === 'demo';
const root = document.getElementById('app');
let app = null;
let period = null;
let viewsKey = '';
let prevPath = '';
function go(hash) { if (location.hash === hash)
    void render();
else
    location.hash = hash; }
window.addEventListener('hashchange', () => void render());
const home = (kind) => (kind === 'DRIVER' ? '#/driver' : '#/dashboard');
/** هيكل تحميل بنفس تكوين الصفحة، فلا يقفز المحتوى عند وصول البيانات. */
function loading(a) {
    const bars = (n) => Array.from({ length: n }, () => h('i'));
    const body = h('div', { class: 'skel', role: 'status', 'aria-label': t('جارٍ التحميل', 'Loading') }, h('i', { class: 'sk-t' }), h('div', { class: 'home-grid' }, h('div', { class: 'col' }, h('div', { class: 'panel-x' }, bars(3)), h('div', { class: 'panel-x' }, bars(4))), h('div', { class: 'panel-x' }, bars(7))));
    return a ? shell(a, location.hash, { title: t('جارٍ التحميل', 'Loading'), bare: true }, body) : h('div', { class: 'page' }, body);
}
function errorView(e) {
    const err = e instanceof ApiError ? e : new ApiError(0, 'ERR', 'حدث خطأ غير متوقع.', 'Unexpected error.');
    return h('div', { class: 'state-box', role: 'alert' }, icon('CircleAlert', { size: 22 }), h('p', {}, tl(err)), h('button', { type: 'button', class: 'btn ghost sm', onclick: () => void render() }, t('إعادة المحاولة', 'Try again')));
}
let seq = 0;
async function render() {
    const my = ++seq;
    applyLang();
    document.title = t('مسار | MASAR by VIGIL', 'MASAR by VIGIL');
    const hash = location.hash || '#/login';
    const [path, qs] = hash.split('?');
    try {
        if (path === '#/login' || !backend.hasSession()) {
            if (backend.hasSession()) {
                const me = await backend.me();
                return go(home(me.kind));
            }
            app = null;
            root.replaceChildren(loginPage({ backend, isDemo, rerender: () => void render(), onIn: () => { app = null; go('#/dashboard'); } }));
            if (path !== '#/login')
                history.replaceState(null, '', '#/login');
            return;
        }
        if (!app) {
            if (!root.firstElementChild || root.querySelector('.login'))
                root.replaceChildren(loading(null));
            await backend.ready();
            const me = await backend.me();
            viewsKey = '';
            const at = backend.generatedAt ? new Date(await backend.generatedAt()) : new Date();
            const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(at);
            app = { backend, isDemo, me, today, period, dash: null, views: null, approvalsCount: null, query: new URLSearchParams(), go, rerender: () => void render(),
                setPeriod: (p) => { period = p; app.period = p; void render(); },
                logout: () => { backend.logout(); app = null; go('#/login'); } };
        }
        const a = app;
        a.query = new URLSearchParams(qs ?? '');
        const staff = a.me.kind !== 'DRIVER';
        if (!root.querySelector('.app'))
            root.replaceChildren(loading(a));
        else
            root.querySelector('.page')?.setAttribute('aria-busy', 'true');
        let view;
        const m = /^#\/vehicles\/(\d+)$/.exec(path), ac = /^#\/accidents\/(\d+)$/.exec(path), da = /^#\/driver\/accidents\/(\d+)$/.exec(path);
        if (staff) {
            // اللوحة + ملفات السيارات للفترة (للعدّادات والعقود والبلاغات). الصلاحيات يطبّقها الخادم.
            const d = await backend.dashboard(period ?? undefined);
            period = { from: d.from, to: d.to };
            a.period = period;
            a.dash = d;
            const key = `${d.from}_${d.to}`;
            // التحميل الأول قد يتداخل مع انتقال سريع فينشأ app جديد بلا ملفات، فلا يكفي المفتاح وحده
            if (!a.views || viewsKey !== key) {
                a.views = await backend.vehicles(period);
                viewsKey = key;
            }
            if (a.me.kind === 'OWNER' && a.approvalsCount === null)
                a.approvalsCount = (await backend.approvals()).expenses.length;
            if (path === '#/dashboard')
                view = homePage(a, d);
            else if (path === '#/tasks')
                view = tasksPage(a, d);
            else if (path === '#/vehicles' && can(a, 'vehicles.view'))
                view = fleetPage(a, d);
            else if (m) {
                const id = Number(m[1]);
                const [v, ap, acc, docs] = await Promise.all([backend.vehicle(id, period), a.me.kind === 'OWNER' ? backend.approvals() : null,
                    can(a, 'accidents.view') ? backend.accidents(new URLSearchParams({ vehicle: String(id) })) : null, can(a, 'documents.view') ? backend.vehicleDocuments(id) : null]);
                view = vehiclePage(a, v, ap, acc, docs);
            }
            else if (path === '#/accidents' && can(a, 'accidents.view'))
                view = accidentsPage(a, await backend.accidents(a.query));
            else if (ac && can(a, 'accidents.view'))
                view = accidentPage(a, await backend.accident(Number(ac[1])));
            else if (path === '#/documents' && can(a, 'documents.view'))
                view = documentsPage(a, await backend.documents(a.query));
            else if (path === '#/integrations' && can(a, 'integrations.view'))
                view = integrationsPage(a, await backend.integrations());
            else if (path === '#/contracts' && can(a, 'contracts.view'))
                view = contractsPage(a);
            else if (path === '#/issues' && (can(a, 'issues.view') || can(a, 'issues.manage')))
                view = issuesPage(a);
            else if ((path === '#/expenses' || path === '#/approvals') && can(a, 'costs.view')) {
                const ap = a.me.kind === 'OWNER' ? await backend.approvals() : null;
                if (ap)
                    a.approvalsCount = ap.expenses.length;
                view = expensesPage(a, d, ap);
            }
            else if (path === '#/reports' && can(a, 'reports.view') && can(a, 'costs.view'))
                view = reportsPage(a, d);
            else
                return go('#/dashboard');
        }
        else {
            const d = await backend.driverHome();
            if (path === '#/driver')
                view = driverHomePage(a, d);
            else if (path === '#/driver/report')
                view = driverReportPage(a, d);
            else if (path === '#/driver/issues')
                view = driverIssuesPage(a, d);
            else if (path === '#/driver/accidents' && can(a, 'driver.accidents'))
                view = driverAccidentsPage(a, await backend.accidents(a.query), d);
            else if (path === '#/driver/accidents/new' && can(a, 'driver.accidents'))
                view = driverAccidentNewPage(a, d);
            else if (da && can(a, 'driver.accidents'))
                view = driverAccidentPage(a, await backend.accident(Number(da[1])));
            else
                return go('#/driver');
        }
        if (my !== seq)
            return;
        const samePage = prevPath === path;
        if (!samePage)
            document.querySelectorAll('.drawer-wrap, .sheet-wrap').forEach((e) => e.remove());
        const y = scrollY;
        root.replaceChildren(view);
        if (!samePage) {
            view.querySelector('.page')?.classList.add('enter');
            scrollTo(0, 0);
            document.getElementById('main')?.focus({ preventScroll: true });
        }
        else
            scrollTo(0, y);
        prevPath = path;
    }
    catch (e) {
        if (my !== seq)
            return;
        if (e instanceof ApiError && e.status === 401) {
            backend.logout();
            app = null;
            go('#/login');
            return;
        }
        if (e instanceof ApiError && e.code === 'DEMO_PERIOD' && period) {
            period = null;
            if (app)
                app.period = null;
        }
        root.replaceChildren(app ? shell(app, location.hash, { title: t('تعذّر العرض', 'Could not load') }, errorView(e)) : h('div', { class: 'pad' }, errorView(e)));
    }
}
void render();
