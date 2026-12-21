import { ApiError, DemoBackend, HttpBackend } from './api.js';
import { h, icon } from './dom.js';
import { applyLang, t, tl } from './i18n.js';
import { approvalsPage } from './pages/approvals.js';
import { driverHomePage, driverIssuesPage, driverReportPage } from './pages/driver.js';
import { dashboardPage, vehiclesPage } from './pages/fleet.js';
import { loginPage } from './pages/login.js';
import { vehiclePage } from './pages/vehicle.js';
import { shell } from './shell.js';
const API_BASE = (window.MASAR_CONFIG?.apiBase ?? '').trim();
const backend = API_BASE ? new HttpBackend(API_BASE) : new DemoBackend('./demo-data.json');
const isDemo = backend.mode === 'demo';
const root = document.getElementById('app');
let app = null;
let period = null;
let prevHash = '';
function go(hash) { if (location.hash === hash)
    void render();
else
    location.hash = hash; }
window.addEventListener('hashchange', () => void render());
const home = (kind) => (kind === 'DRIVER' ? '#/driver' : '#/dashboard');
function loading() {
    return h('div', { class: 'loading', role: 'status', 'aria-label': t('جارٍ التحميل', 'Loading') }, h('span'), h('span'), h('span'));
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
    try {
        if (hash === '#/login' || !backend.hasSession()) {
            if (backend.hasSession()) {
                const me = await backend.me();
                return go(home(me.kind));
            }
            app = null;
            root.replaceChildren(loginPage({ backend, isDemo, rerender: () => void render(), onIn: () => { app = null; go('#/dashboard'); } }));
            if (hash !== '#/login')
                history.replaceState(null, '', '#/login');
            return;
        }
        if (!app) {
            await backend.ready();
            const me = await backend.me();
            app = { backend, isDemo, me, period, dash: null, approvalsCount: null, go, rerender: () => void render(),
                setPeriod: (p) => { period = p; app.period = p; void render(); },
                logout: () => { backend.logout(); app = null; sessionStorage.removeItem('masar-q'); go('#/login'); } };
        }
        const a = app;
        const staff = a.me.kind !== 'DRIVER';
        if (!root.querySelector('.app'))
            root.replaceChildren(loading());
        else
            root.querySelector('.page')?.setAttribute('aria-busy', 'true');
        let view;
        const m = /^#\/vehicles\/(\d+)$/.exec(hash);
        if (staff) {
            // اللوحة تُحمّل للتنبيهات وقائمة السيارات وعدّاد الاعتمادات (من الخادم حسب الصلاحية)
            const d = await backend.dashboard(period ?? undefined);
            period = { from: d.from, to: d.to };
            a.period = period;
            a.dash = d;
            if (a.me.kind === 'OWNER' && a.approvalsCount === null)
                a.approvalsCount = (await backend.approvals()).expenses.length;
            if (hash === '#/dashboard')
                view = dashboardPage(a, d);
            else if (hash === '#/vehicles')
                view = vehiclesPage(a, d);
            else if (m)
                view = vehiclePage(a, await backend.vehicle(Number(m[1]), period));
            else if (hash === '#/approvals' && a.me.kind === 'OWNER') {
                const ap = await backend.approvals();
                a.approvalsCount = ap.expenses.length;
                view = approvalsPage(a, ap);
            }
            else
                return go('#/dashboard');
        }
        else {
            const d = await backend.driverHome();
            if (hash === '#/driver')
                view = driverHomePage(a, d);
            else if (hash === '#/driver/report')
                view = driverReportPage(a, d);
            else if (hash === '#/driver/issues')
                view = driverIssuesPage(a, d);
            else
                return go('#/driver');
        }
        if (my !== seq)
            return;
        const samePage = prevHash === hash;
        const y = scrollY;
        root.replaceChildren(view);
        if (!samePage) {
            view.querySelector('.page')?.classList.add('enter');
            scrollTo(0, 0);
            document.getElementById('main')?.focus({ preventScroll: true });
        }
        else
            scrollTo(0, y);
        prevHash = hash;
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
