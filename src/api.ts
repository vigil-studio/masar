/**
 * طبقة الاتصال. وضعان:
 * - demo: يقرأ لقطة بيانات مصطنعة (demo-data.json) مولّدة من منطق الخادم. لا يعتمد ولا يحفظ شيئًا.
 * - api: يتصل بخادم مسار الخاص عبر /api/v1 برمز Bearer. كل قرار صلاحية واعتماد يتم في الخادم.
 * لا يوجد هنا أي منطق صلاحيات: إخفاء زر في الواجهة للراحة فقط، والخادم هو من يرفض.
 */
export type Kind = 'OWNER' | 'STAFF' | 'DRIVER';
export type Me = {
  user: { id: number; name: string; driverCode: string | null; mustChangePassword: boolean };
  kind: Kind; roleName: { ar: string; en: string }; perms: string[];
  company: { name: string; nameEn: string; isDemo: boolean };
};
export type Cost = {
  rent: number; fuel: number; repair: number; other: number; settlements: number; net: number;
  pending: { count: number; amount: number }; perOrder: number | null;
  orders: { status: 'OK' | 'NO_ORDERS' | 'NO_REPORT' | 'INCOMPLETE'; matched: number; reasons: { ar: string; en: string }[] };
};
export type Custody = { status: string; driver: string; driverCode: string | null } | null;
export type Dashboard = {
  from: string; to: string;
  fleet: { working: number; available: number; stopped: number; reserved: number; total: number };
  totals: { net: number; pending: { count: number; amount: number } } | null;
  alerts: { kind: string; vehicleId: number | null; severity: 'high' | 'mid'; ar: string; en: string }[];
  vehicles: { id: number; code: string; plate: string; make: string; model: string; opStatus: string; custody: Custody; cost: Cost | null }[];
};
export type VehicleView = {
  from: string; to: string;
  vehicle: { id: number; code: string; plate: string; make: string; model: string; year: number; ownership: string; opStatus: string };
  custody: Custody; odometer: { value: number; at: string } | null; cost: Cost | null;
  contract?: { number: string; office: string; startDate: string; endDate: string; pricingBasis: string; rentAmount: number; kmLimit: number | null; kmLimitScope: string | null; startOdometer: number | null; active: boolean; services: { type: string; label: string | null; terms: string | null }[] } | null;
  issues?: Issue[] | null;
  custodyHistory?: { status: string; driver: string; driverCode: string | null; startAt: string | null; endAt: string | null; assignedAt: string }[];
};
export type Issue = { id: number; number: number; type: string; description: string; unusable?: boolean; vehicle?: string; stage: { ar: string; en: string; kind: string }; createdAt: string };
export type Approvals = {
  expenses: { id: number; category: { ar: string; en: string }; vehicle: string | null; description: string; source: string; serviceStart: string; serviceEnd: string; net: number; vat: number; total: number; overrun: boolean; estimate: number | null;
    docDate?: string; hasDocument?: boolean; docException?: string | null; vatRateBp?: number; createdBy?: string | null; createdAt?: string }[];
  otherPending: { estimates: number; settlements: number };
};
export type DriverHome = { custody: { status: string; vehicle: { code: string; plate: string; make: string; model: string } } | null; odometer: { value: number; at: string } | null; openIssues: number; issues?: Issue[] };
export type Period = { from: string; to: string };

export class ApiError extends Error {
  constructor(public status: number, public code: string, public ar: string, public en: string) { super(en); }
}

export interface Backend {
  mode: 'demo' | 'api';
  generatedAt?(): Promise<string>; // في العرض: يوم اللقطة، حتى تتفق «باقي X يوم» مع تنبيهات الخادم
  periods(): Period[] | null; // في العرض: الفترات المتاحة في اللقطة فقط
  ready(): Promise<void>;
  preview?(): Promise<{ dash: Dashboard | null; car: VehicleView | null }>;
  loginDemo?(role: 'owner' | 'ops' | 'driver'): Promise<void>;
  login?(phone: string, password: string): Promise<void>;
  logout(): void;
  hasSession(): boolean;
  me(): Promise<Me>;
  dashboard(p?: Period): Promise<Dashboard>;
  vehicle(id: number, p: Period): Promise<VehicleView>;
  approvals(): Promise<Approvals>;
  decide(id: number, decision: 'approve' | 'reject', note?: string, acknowledgeOverrun?: boolean): Promise<{ id: number; status: string }>;
  driverHome(): Promise<DriverHome>;
}

/* ---------------- العرض التجريبي ---------------- */
type Snapshot = {
  generatedAt: string; periods: Period[];
  roles: {
    owner: { me: Me; dashboards: Record<string, Dashboard>; vehicles: Record<string, VehicleView>; approvals: Approvals };
    ops: { me: Me; dashboards: Record<string, Dashboard>; vehicles: Record<string, VehicleView>; approvals: null };
    driver: { me: Me; home: DriverHome };
  };
};
const DEMO_ROLE_KEY = 'masar-demo-role';
const forbidden = () => new ApiError(403, 'FORBIDDEN', 'غير مسموح لهذا الدور.', 'Not allowed for this role.');

export class DemoBackend implements Backend {
  mode = 'demo' as const;
  private snap: Snapshot | null = null;
  constructor(private url: string) {}
  private async data() {
    if (!this.snap) {
      const r = await fetch(this.url, { cache: 'no-cache' });
      if (!r.ok) throw new ApiError(r.status, 'NO_DEMO', 'تعذر تحميل بيانات العرض.', 'Could not load demo data.');
      this.snap = (await r.json()) as Snapshot;
    }
    return this.snap;
  }
  private role(): 'owner' | 'ops' | 'driver' {
    const r = sessionStorage.getItem(DEMO_ROLE_KEY);
    if (r === 'owner' || r === 'ops' || r === 'driver') return r;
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
  async loginDemo(role: 'owner' | 'ops' | 'driver') { await this.data(); sessionStorage.setItem(DEMO_ROLE_KEY, role); }
  logout() { sessionStorage.removeItem(DEMO_ROLE_KEY); }
  hasSession() { return !!sessionStorage.getItem(DEMO_ROLE_KEY); }
  async generatedAt() { return (await this.data()).generatedAt; }
  async me() { return (await this.data()).roles[this.role()].me; }
  async dashboard(p?: Period) {
    const s = await this.data(); const r = this.role();
    if (r === 'driver') throw forbidden();
    const per = p ?? s.periods[0];
    const d = s.roles[r].dashboards[`${per.from}_${per.to}`];
    if (!d) throw new ApiError(400, 'DEMO_PERIOD', 'هذه الفترة غير متاحة في العرض التجريبي.', 'This period is not available in the demo.');
    return d;
  }
  async vehicle(id: number, p: Period) {
    const s = await this.data(); const r = this.role();
    if (r === 'driver') throw forbidden();
    const v = s.roles[r].vehicles[`${id}_${p.from}_${p.to}`];
    if (!v) throw new ApiError(404, 'NOT_FOUND', 'غير موجود في العرض.', 'Not in the demo data.');
    return v;
  }
  async approvals() {
    const s = await this.data();
    if (this.role() !== 'owner') throw forbidden();
    return s.roles.owner.approvals;
  }
  async decide(): Promise<{ id: number; status: string }> {
    throw new ApiError(503, 'DEMO_READONLY', 'الاعتماد يتم في الخادم الخاص، وهو غير متصل في هذا العرض التجريبي.', 'Approval runs on the private server, which is not connected in this demo.');
  }
  async driverHome() {
    const s = await this.data();
    if (this.role() !== 'driver') throw forbidden();
    return s.roles.driver.home;
  }
}

/* ---------------- الخادم الفعلي ---------------- */
const TOKEN_KEY = 'masar-token';
const DEVICE_KEY = 'masar-device';

export class HttpBackend implements Backend {
  mode = 'api' as const;
  constructor(private base: string) {}
  periods() { return null; }
  async ready() {}
  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const h = new Headers(init.headers);
    const tok = sessionStorage.getItem(TOKEN_KEY);
    if (tok) h.set('Authorization', `Bearer ${tok}`);
    if (init.body) h.set('Content-Type', 'application/json');
    let r: Response;
    try {
      r = await fetch(this.base.replace(/\/$/, '') + '/api/v1' + path, { ...init, headers: h, credentials: 'omit', mode: 'cors' });
    } catch {
      throw new ApiError(0, 'NETWORK', 'تعذر الاتصال بالخادم.', 'Could not reach the server.');
    }
    const body = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = (body as { error?: { code: string; ar: string; en: string } }).error;
      if (r.status === 401) sessionStorage.removeItem(TOKEN_KEY);
      throw new ApiError(r.status, e?.code ?? 'ERROR', e?.ar ?? 'حدث خطأ.', e?.en ?? 'Something went wrong.');
    }
    return body as T;
  }
  async login(phone: string, password: string) {
    const dev = localStorage.getItem(DEVICE_KEY);
    const r = await this.call<{ token: string; device: string }>('/auth/login', { method: 'POST', body: JSON.stringify({ phone, password }), headers: dev ? { 'X-Masar-Device': dev } : {} });
    sessionStorage.setItem(TOKEN_KEY, r.token);
    localStorage.setItem(DEVICE_KEY, r.device);
  }
  logout() { sessionStorage.removeItem(TOKEN_KEY); }
  hasSession() { return !!sessionStorage.getItem(TOKEN_KEY); }
  me() { return this.call<Me>('/me'); }
  dashboard(p?: Period) { return this.call<Dashboard>('/dashboard' + (p ? `?from=${p.from}&to=${p.to}` : '')); }
  vehicle(id: number, p: Period) { return this.call<VehicleView>(`/vehicles/${id}?from=${p.from}&to=${p.to}`); }
  approvals() { return this.call<Approvals>('/approvals'); }
  decide(id: number, decision: 'approve' | 'reject', note?: string, acknowledgeOverrun?: boolean) {
    return this.call<{ id: number; status: string }>(`/approvals/expenses/${id}`, { method: 'POST', body: JSON.stringify({ decision, note, acknowledgeOverrun }) });
  }
  driverHome() { return this.call<DriverHome>('/driver/home'); }
}
