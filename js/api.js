export class ApiError extends Error {
    constructor(status, code, ar, en) {
        super(en);
        this.status = status;
        this.code = code;
        this.ar = ar;
        this.en = en;
    }
}
const DEMO_ROLE_KEY = 'masar-demo-role';
const forbidden = () => new ApiError(403, 'FORBIDDEN', 'غير مسموح لهذا الدور.', 'Not allowed for this role.');
export class DemoBackend {
    constructor(url) {
        this.url = url;
        this.mode = 'demo';
        this.snap = null;
    }
    async data() {
        if (!this.snap) {
            const r = await fetch(this.url, { cache: 'no-cache' });
            if (!r.ok)
                throw new ApiError(r.status, 'NO_DEMO', 'تعذر تحميل بيانات العرض.', 'Could not load demo data.');
            this.snap = (await r.json());
        }
        return this.snap;
    }
    role() {
        const r = sessionStorage.getItem(DEMO_ROLE_KEY);
        if (r === 'owner' || r === 'ops' || r === 'driver')
            return r;
        throw new ApiError(401, 'UNAUTHENTICATED', 'اختر دورًا للتجربة.', 'Pick a role to try.');
    }
    periods() { return this.snap?.periods ?? null; }
    async ready() { await this.data(); }
    /** معاينة شاشة الدخول: لوحة المالك لآخر فترة مكتملة في اللقطة (بيانات مصطنعة). */
    async preview() {
        const s = await this.data();
        const per = s.periods[s.periods.length - 1];
        const dash = s.roles.owner.dashboards[`${per.from}_${per.to}`] ?? null;
        const best = dash?.vehicles.find((v) => v.cost?.perOrder != null) ?? null;
        const car = best ? s.roles.owner.vehicles[`${best.id}_${per.from}_${per.to}`] ?? null : null;
        return { dash, car };
    }
    async loginDemo(role) { await this.data(); sessionStorage.setItem(DEMO_ROLE_KEY, role); }
    logout() { sessionStorage.removeItem(DEMO_ROLE_KEY); }
    hasSession() { return !!sessionStorage.getItem(DEMO_ROLE_KEY); }
    async generatedAt() { return (await this.data()).generatedAt; }
    async me() { return (await this.data()).roles[this.role()].me; }
    async dashboard(p) {
        const s = await this.data();
        const r = this.role();
        if (r === 'driver')
            throw forbidden();
        const per = p ?? s.periods[0];
        const d = s.roles[r].dashboards[`${per.from}_${per.to}`];
        if (!d)
            throw new ApiError(400, 'DEMO_PERIOD', 'هذه الفترة غير متاحة في العرض التجريبي.', 'This period is not available in the demo.');
        return d;
    }
    async vehicle(id, p) {
        const s = await this.data();
        const r = this.role();
        if (r === 'driver')
            throw forbidden();
        const v = s.roles[r].vehicles[`${id}_${p.from}_${p.to}`];
        if (!v)
            throw new ApiError(404, 'NOT_FOUND', 'غير موجود في العرض.', 'Not in the demo data.');
        return v;
    }
    async approvals() {
        const s = await this.data();
        if (this.role() !== 'owner')
            throw forbidden();
        return s.roles.owner.approvals;
    }
    async decide() {
        throw new ApiError(503, 'DEMO_READONLY', 'الاعتماد يتم في الخادم الخاص، وهو غير متصل في هذا العرض التجريبي.', 'Approval runs on the private server, which is not connected in this demo.');
    }
    async driverHome() {
        const s = await this.data();
        if (this.role() !== 'driver')
            throw forbidden();
        return s.roles.driver.home;
    }
}
/* ---------------- الخادم الفعلي ---------------- */
const TOKEN_KEY = 'masar-token';
const DEVICE_KEY = 'masar-device';
export class HttpBackend {
    constructor(base) {
        this.base = base;
        this.mode = 'api';
    }
    periods() { return null; }
    async ready() { }
    async call(path, init = {}) {
        const h = new Headers(init.headers);
        const tok = sessionStorage.getItem(TOKEN_KEY);
        if (tok)
            h.set('Authorization', `Bearer ${tok}`);
        if (init.body)
            h.set('Content-Type', 'application/json');
        let r;
        try {
            r = await fetch(this.base.replace(/\/$/, '') + '/api/v1' + path, { ...init, headers: h, credentials: 'omit', mode: 'cors' });
        }
        catch {
            throw new ApiError(0, 'NETWORK', 'تعذر الاتصال بالخادم.', 'Could not reach the server.');
        }
        const body = await r.json().catch(() => ({}));
        if (!r.ok) {
            const e = body.error;
            if (r.status === 401)
                sessionStorage.removeItem(TOKEN_KEY);
            throw new ApiError(r.status, e?.code ?? 'ERROR', e?.ar ?? 'حدث خطأ.', e?.en ?? 'Something went wrong.');
        }
        return body;
    }
    async login(phone, password) {
        const dev = localStorage.getItem(DEVICE_KEY);
        const r = await this.call('/auth/login', { method: 'POST', body: JSON.stringify({ phone, password }), headers: dev ? { 'X-Masar-Device': dev } : {} });
        sessionStorage.setItem(TOKEN_KEY, r.token);
        localStorage.setItem(DEVICE_KEY, r.device);
    }
    logout() { sessionStorage.removeItem(TOKEN_KEY); }
    hasSession() { return !!sessionStorage.getItem(TOKEN_KEY); }
    me() { return this.call('/me'); }
    dashboard(p) { return this.call('/dashboard' + (p ? `?from=${p.from}&to=${p.to}` : '')); }
    vehicle(id, p) { return this.call(`/vehicles/${id}?from=${p.from}&to=${p.to}`); }
    approvals() { return this.call('/approvals'); }
    decide(id, decision, note, acknowledgeOverrun) {
        return this.call(`/approvals/expenses/${id}`, { method: 'POST', body: JSON.stringify({ decision, note, acknowledgeOverrun }) });
    }
    driverHome() { return this.call('/driver/home'); }
}
