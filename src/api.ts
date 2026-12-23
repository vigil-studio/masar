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
  orders: { status: 'OK' | 'NO_ORDERS' | 'NO_REPORT' | 'INCOMPLETE'; matched: number; reasons: { ar: string; en: string }[]; notes: { ar: string; en: string }[]; /** فترة لم تنتهِ: آخر يوم محسوب */ through: string | null; /** التكلفة المقابلة للطلبات المحسوبة */ net: number };
};
export type Custody = { status: string; driver: string; driverCode: string | null } | null;
export type Dashboard = {
  from: string; to: string;
  fleet: { working: number; available: number; stopped: number; reserved: number; total: number };
  totals: { net: number; pending: { count: number; amount: number } } | null;
  attention?: { accidents: number | null; documents: { expired: number; expiring: number } | null };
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
export type Paged<T> = { items: T[]; page: number; pages: number; total: number };
export type FileRef = { id: number; name: string; mime: string; size: number };
type Costs = { approved: number; pending: number };
export type AccidentRow = { id: number; number: number; status: string; occurredAt: string; place: string; unusable: boolean; vehicle: { id: number; code: string; plate: string }; driver: string | null; assignee: string | null; cost: Costs | null };
export type Accidents = Paged<AccidentRow> & { counts: Record<string, number> };
export type Accident = Omit<AccidentRow, 'cost'> & { createdAt: string; description: string; externalRef: string | null; externalBy: string | null; closeReason: string | null; reporter: string; files: FileRef[]; cost: Costs | null;
  issues: { id: number; number: number; stage: { ar: string; en: string; kind: string } }[];
  events: { kind: string; from: string | null; to: string | null; at: string; by: string | null; note: string | null }[];
  expenses: { id: number; description: string; category: { ar: string; en: string }; status: string; total: number; issue: number | null }[] | null };
export type DocStatus = 'EXPIRED' | 'EXPIRING' | 'MISSING' | 'NO_EXPIRY' | 'VALID';
type Expiry = { expiryDate: string | null; expiryCalendar: string | null; expiryInput: string | null; daysLeft: number | null };
export type DocRow = Expiry & { key: string; vehicleId: number; code: string; plate: string; type: string; status: DocStatus };
export type Documents = Paged<DocRow> & { counts: Record<DocStatus, number> };
export type DocVersion = Expiry & { id: number; version: number; status: DocStatus; number: string | null; issuer: string | null; notes: string | null; issueDate: string | null; uploader: string; uploadedAt: string; files: FileRef[] };
export type VehicleDocs = { types: { type: string; current: DocVersion | null; history: DocVersion[] }[] };
export type Integrations = { providers: { provider: string; kind: string; simulated: boolean; state: string; missing: { ar: string; en: string }[]; lastSuccessAt: string | null }[] };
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
  vehicles(p: Period): Promise<VehicleView[]>;
  accidents(q: URLSearchParams): Promise<Accidents>;
  accident(id: number): Promise<Accident>;
  documents(q: URLSearchParams): Promise<Documents>;
  vehicleDocuments(id: number): Promise<VehicleDocs>;
  integrations(): Promise<Integrations>;
  file(id: number): Promise<Blob>;
  newAccident(f: FormData): Promise<{ id: number }>;
  accidentStatus(id: number, status: string, note: string): Promise<unknown>;
  uploadDocument(f: FormData): Promise<unknown>;
}

/* ---------------- العرض التجريبي ---------------- */
type FleetOps = { accidents: Accidents; accident: Record<string, Accident>; documents: Documents; vehicleDocuments: Record<string, VehicleDocs>; integrations: Integrations };
type Snapshot = {
  generatedAt: string; periods: Period[];
  roles: {
    owner: { me: Me; dashboards: Record<string, Dashboard>; vehicles: Record<string, VehicleView>; approvals: Approvals; fleet: FleetOps };
    ops: { me: Me; dashboards: Record<string, Dashboard>; vehicles: Record<string, VehicleView>; approvals: null; fleet: FleetOps };
    driver: { me: Me; home: DriverHome; fleet: Pick<FleetOps, 'accidents' | 'accident'> };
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
    throw new ApiError(503, 'DEMO_READONLY', 'هذا الإجراء يتم في الخادم، وهو غير متصل في هذا العرض التجريبي.', 'This action runs on the server, which is not connected in this demo.');
  }
  async driverHome() {
    const s = await this.data();
    if (this.role() !== 'driver') throw forbidden();
    return s.roles.driver.home;
  }
  async vehicles(p: Period) { const d = await this.dashboard(p); return Promise.all(d.vehicles.map((v) => this.vehicle(v.id, p))); }
  /** التصفية هنا على اللقطة فقط لأنها صغيرة. في وضع API التصفية والصفحات في الخادم. */
  private async fleet() { const s = await this.data(), r = this.role(); if (r === 'driver') throw forbidden(); return s.roles[r].fleet; }
  async accidents(q: URLSearchParams) {
    const s = await this.data(), src = s.roles[this.role()].fleet.accidents, needle = (q.get('q') ?? '').trim().replace(/^#/, ''), v = Number(q.get('vehicle')) || 0;
    const base = src.items.filter((a) => (!v || a.vehicle.id === v) && (!needle || [a.number, a.vehicle.code, a.vehicle.plate, a.place, a.driver ?? ''].join(' ').includes(needle)));
    const items = base.filter((a) => !q.get('status') || a.status === q.get('status'));
    return { items, page: 1, pages: 1, total: items.length, counts: Object.fromEntries(Object.keys(src.counts).map((k) => [k, base.filter((a) => a.status === k).length])) };
  }
  async accident(id: number) {
    const a = (await this.data()).roles[this.role()].fleet.accident[id];
    if (!a) throw new ApiError(404, 'NOT_FOUND', 'غير موجود في العرض.', 'Not in the demo data.');
    return a;
  }
  async documents(q: URLSearchParams) {
    const src = (await this.fleet()).documents, needle = (q.get('q') ?? '').trim().toLowerCase();
    const base = src.items.filter((d) => (!q.get('type') || d.type === q.get('type')) && (!needle || `${d.code} ${d.plate}`.toLowerCase().includes(needle)));
    const items = base.filter((d) => !q.get('status') || d.status === q.get('status'));
    return { items, page: 1, pages: 1, total: items.length, counts: Object.fromEntries(Object.keys(src.counts).map((k) => [k, base.filter((d) => d.status === k).length])) as Documents['counts'] };
  }
  async vehicleDocuments(id: number) { return (await this.fleet()).vehicleDocuments[id]; }
  async integrations() { return (await this.fleet()).integrations; }
  file(): Promise<Blob> { return this.decide() as never; }
  newAccident(): Promise<{ id: number }> { return this.decide(); }
  accidentStatus() { return this.decide(); }
  uploadDocument() { return this.decide(); }
}

/* ---------------- الخادم الفعلي ---------------- */
const TOKEN_KEY = 'masar-token';
const DEVICE_KEY = 'masar-device';

export class HttpBackend implements Backend {
  mode = 'api' as const;
  constructor(private base: string) {}
  periods() { return null; }
  async ready() {}
  private async call<T>(path: string, init: RequestInit = {}, blob = false): Promise<T> {
    const h = new Headers(init.headers);
    const tok = sessionStorage.getItem(TOKEN_KEY);
    if (tok) h.set('Authorization', `Bearer ${tok}`);
    if (init.body && !(init.body instanceof FormData)) h.set('Content-Type', 'application/json');
    let r: Response;
    try {
      r = await fetch(this.base.replace(/\/$/, '') + '/api/v1' + path, { ...init, headers: h, credentials: 'omit', mode: 'cors' });
    } catch {
      throw new ApiError(0, 'NETWORK', 'تعذر الاتصال بالخادم.', 'Could not reach the server.');
    }
    if (blob && r.ok) return (await r.blob()) as T;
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
  async vehicles(p: Period) { return (await this.call<{ items: VehicleView[] }>(`/vehicles?from=${p.from}&to=${p.to}`)).items; }
  accidents(q: URLSearchParams) { return this.call<Accidents>(`/accidents?${q}`); }
  accident(id: number) { return this.call<Accident>(`/accidents/${id}`); }
  documents(q: URLSearchParams) { return this.call<Documents>(`/documents?${q}`); }
  vehicleDocuments(id: number) { return this.call<VehicleDocs>(`/vehicles/${id}/documents`); }
  integrations() { return this.call<Integrations>('/integrations'); }
  file(id: number) { return this.call<Blob>(`/files/${id}`, {}, true); }
  newAccident(f: FormData) { return this.call<{ id: number }>('/accidents', { method: 'POST', body: f }); }
  accidentStatus(id: number, status: string, note: string) { return this.call(`/accidents/${id}/status`, { method: 'POST', body: JSON.stringify({ status, note }) }); }
  uploadDocument(f: FormData) { return this.call('/documents', { method: 'POST', body: f }); }
}
