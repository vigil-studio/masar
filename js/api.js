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
        throw new ApiError(503, 'DEMO_READONLY', 'هذا الإجراء يتم في الخادم، وهو غير متصل في هذا العرض التجريبي.', 'This action runs on the server, which is not connected in this demo.');
    }
    async driverHome() {
        const s = await this.data();
        if (this.role() !== 'driver')
            throw forbidden();
        return s.roles.driver.home;
    }
    async vehicles(p) { const d = await this.dashboard(p); return Promise.all(d.vehicles.map((v) => this.vehicle(v.id, p))); }
    /** التصفية هنا على اللقطة فقط لأنها صغيرة. في وضع API التصفية والصفحات في الخادم. */
    async fleet() { const s = await this.data(), r = this.role(); if (r === 'driver')
        throw forbidden(); return s.roles[r].fleet; }
    async accidents(q) {
        const s = await this.data(), src = s.roles[this.role()].fleet.accidents, needle = (q.get('q') ?? '').trim().replace(/^#/, ''), v = Number(q.get('vehicle')) || 0;
        const base = src.items.filter((a) => (!v || a.vehicle.id === v) && (!needle || [a.number, a.vehicle.code, a.vehicle.plate, a.place, a.driver ?? ''].join(' ').includes(needle)));
        const items = base.filter((a) => !q.get('status') || a.status === q.get('status'));
        return { items, page: 1, pages: 1, total: items.length, counts: Object.fromEntries(Object.keys(src.counts).map((k) => [k, base.filter((a) => a.status === k).length])) };
    }
    async accident(id) {
        const a = (await this.data()).roles[this.role()].fleet.accident[id];
        if (!a)
            throw new ApiError(404, 'NOT_FOUND', 'غير موجود في العرض.', 'Not in the demo data.');
        return a;
    }
    async documents(q) {
        const src = (await this.fleet()).documents, needle = (q.get('q') ?? '').trim().toLowerCase();
        const base = src.items.filter((d) => (!q.get('type') || d.type === q.get('type')) && (!needle || `${d.code} ${d.plate}`.toLowerCase().includes(needle)));
        const items = base.filter((d) => !q.get('status') || d.status === q.get('status'));
        return { items, page: 1, pages: 1, total: items.length, counts: Object.fromEntries(Object.keys(src.counts).map((k) => [k, base.filter((d) => d.status === k).length])) };
    }
    async vehicleDocuments(id) { return (await this.fleet()).vehicleDocuments[id]; }
    async integrations() { return (await this.fleet()).integrations; }
    file() { return this.decide(); }
    newAccident() { return this.decide(); }
    accidentStatus() { return this.decide(); }
    uploadDocument() { return this.decide(); }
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
    async call(path, init = {}, blob = false) {
        const h = new Headers(init.headers);
        const tok = sessionStorage.getItem(TOKEN_KEY);
        if (tok)
            h.set('Authorization', `Bearer ${tok}`);
        if (init.body && !(init.body instanceof FormData))
            h.set('Content-Type', 'application/json');
        let r;
        try {
            r = await fetch(this.base.replace(/\/$/, '') + '/api/v1' + path, { ...init, headers: h, credentials: 'omit', mode: 'cors' });
        }
        catch {
            throw new ApiError(0, 'NETWORK', 'تعذر الاتصال بالخادم.', 'Could not reach the server.');
        }
        if (blob && r.ok)
            return (await r.blob());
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
    async vehicles(p) { return (await this.call(`/vehicles?from=${p.from}&to=${p.to}`)).items; }
    accidents(q) { return this.call(`/accidents?${q}`); }
    accident(id) { return this.call(`/accidents/${id}`); }
    documents(q) { return this.call(`/documents?${q}`); }
    vehicleDocuments(id) { return this.call(`/vehicles/${id}/documents`); }
    integrations() { return this.call('/integrations'); }
    file(id) { return this.call(`/files/${id}`, {}, true); }
    newAccident(f) { return this.call('/accidents', { method: 'POST', body: f }); }
    accidentStatus(id, status, note) { return this.call(`/accidents/${id}/status`, { method: 'POST', body: JSON.stringify({ status, note }) }); }
    uploadDocument(f) { return this.call('/documents', { method: 'POST', body: f }); }
}
