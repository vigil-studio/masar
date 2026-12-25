/**
 * طبقة الاتصال. وضعان:
 * - demo: يقرأ لقطة بيانات مصطنعة (demo-data.json) مولّدة من منطق الخادم. لا يعتمد ولا يحفظ شيئًا.
 * - api: يتصل بخادم مسار الخاص عبر /api/v1 برمز Bearer. كل قرار صلاحية واعتماد يتم في الخادم.
 * لا يوجد هنا أي منطق صلاحيات: إخفاء زر في الواجهة للراحة فقط، والخادم هو من يرفض.
 */
import { isDay, needle, type Day, type Instant } from './i18n.js';

export type Kind = 'OWNER' | 'STAFF' | 'DRIVER';
export type Me = {
  user: { id: number; name: string; driverCode: string | null; mustChangePassword: boolean };
  kind: Kind; roleName: { ar: string; en: string }; perms: string[];
  company: { name: string; nameEn: string; isDemo: boolean };
};
export type Cost = {
  rent: number; fuel: number; repair: number; other: number; settlements: number; net: number;
  pending: { count: number; amount: number }; perOrder: number | null;
  orders: { status: 'OK' | 'NO_ORDERS' | 'NO_REPORT' | 'INCOMPLETE'; matched: number; reasons: { ar: string; en: string }[]; notes: { ar: string; en: string }[]; /** فترة لم تنتهِ: آخر يوم محسوب */ through: Day | null; /** التكلفة المقابلة للطلبات المحسوبة */ net: number };
};
export type Custody = { status: string; driver: string; driverCode: string | null } | null;
export type Dashboard = {
  from: Day; to: Day;
  fleet: { working: number; available: number; stopped: number; reserved: number; total: number };
  /** archivedNet: جزء من net يخص سيارات مؤرشفة لا تظهر في القائمة (مجموع القائمة + archivedNet = net) */
  totals: { net: number; pending: { count: number; amount: number }; archivedNet?: number } | null;
  attention?: { accidents: number | null; documents: { expired: number; expiring: number } | null };
  alerts: { kind: string; vehicleId: number | null; severity: 'high' | 'mid'; ar: string; en: string }[];
  vehicles: { id: number; code: string; plate: string; make: string; model: string; opStatus: string; custody: Custody; cost: Cost | null }[];
};
export type VehicleView = {
  from: Day; to: Day;
  vehicle: { id: number; code: string; plate: string; make: string; model: string; year: number; ownership: string; opStatus: string };
  custody: Custody; odometer: { value: number; at: Instant } | null; cost: Cost | null;
  contract?: { number: string; office: string; startDate: Day; endDate: Day; pricingBasis: string; /** null لمن لا يملك صلاحية المبالغ */ rentAmount: number | null; kmLimit: number | null; kmLimitScope: string | null; startOdometer: number | null; active: boolean; services: { type: string; label: string | null; terms: string | null }[] } | null;
  issues?: Issue[] | null;
  custodyHistory?: { status: string; driver: string; driverCode: string | null; startAt: Instant | null; endAt: Instant | null; assignedAt: Instant }[];
};
export type Issue = { id: number; number: number; type: string; description: string; unusable?: boolean; vehicle?: string; stage: { ar: string; en: string; kind: string }; createdAt: Instant };
/** ملفات كل السيارات لفترة واحدة */
export type Fleet = { from: Day; to: Day; items: VehicleView[] };
export type Approvals = {
  expenses: { id: number; category: { ar: string; en: string }; vehicle: string | null; description: string; source: string; serviceStart: Day; serviceEnd: Day; net: number; vat: number; total: number; overrun: boolean; estimate: number | null;
    /** رقم نسخة المصروف: يُعاد مع القرار، فيرفضه الخادم إن تغيّر المصروف بعد عرضه */ rev?: number;
    docDate?: Day | null; hasDocument?: boolean; docException?: string | null; vatRateBp?: number; createdBy?: string | null; createdAt?: Instant }[];
  /** العدد الكلي للمعلّق في الخادم. القائمة نفسها بحد أقصى (الأقدم أولًا)، فقد تكون أقصر منه. */
  expensesTotal?: number;
  otherPending: { estimates: number; settlements: number };
};
export type DriverHome = { custody: { status: string; vehicle: { code: string; plate: string; make: string; model: string } } | null; odometer: { value: number; at: Instant } | null; openIssues: number; issues?: Issue[] };
export type Paged<T> = { items: T[]; page: number; pages: number; total: number };
export type FileRef = { id: number; name: string; mime: string; size: number };
type Costs = { approved: number; pending: number };
export type AccidentRow = { id: number; number: number; status: string; occurredAt: Instant; place: string; unusable: boolean; vehicle: { id: number; code: string; plate: string }; driver: string | null; assignee: string | null; cost: Costs | null };
export type Accidents = Paged<AccidentRow> & { counts: Record<string, number> };
export type Accident = Omit<AccidentRow, 'cost'> & { createdAt: Instant; description: string; externalRef: string | null; externalBy: string | null; closeReason: string | null; reporter: string; files: FileRef[]; cost: Costs | null;
  issues: { id: number; number: number; stage: { ar: string; en: string; kind: string } }[];
  events: { kind: string; from: string | null; to: string | null; at: Instant; by: string | null; note: string | null }[];
  expenses: { id: number; description: string; category: { ar: string; en: string }; status: string; total: number; issue: number | null }[] | null };
export type DocStatus = 'EXPIRED' | 'EXPIRING' | 'MISSING' | 'NO_EXPIRY' | 'VALID';
type Expiry = { expiryDate: Day | null; expiryCalendar: string | null; expiryInput: string | null; daysLeft: number | null };
export type DocRow = Expiry & { key: string; vehicleId: number; code: string; plate: string; type: string; status: DocStatus };
export type Documents = Paged<DocRow> & { counts: Record<DocStatus, number> };
export type DocVersion = Expiry & { id: number; version: number; status: DocStatus; number: string | null; issuer: string | null; notes: string | null; issueDate: Day | null; uploader: string; uploadedAt: Instant; files: FileRef[] };
export type VehicleDocs = { types: { type: string; current: DocVersion | null; history: DocVersion[] }[] };
export type Integrations = { providers: { provider: string; kind: string; simulated: boolean; state: string; missing: { ar: string; en: string }[]; lastSuccessAt: Instant | null }[] };
export type Period = { from: Day; to: Day };

export class ApiError extends Error {
  constructor(public status: number, public code: string, public ar: string, public en: string) { super(en); }
}

export interface Backend {
  mode: 'demo' | 'api';
  /** عنوان المنصة الكاملة (الخادم) في وضع API، وnull في العرض التجريبي */
  serverUrl: string | null;
  generatedAt?(): Promise<Instant>; // في العرض: يوم اللقطة، حتى تتفق «باقي X يوم» مع تنبيهات الخادم
  periods(): Period[] | null; // في العرض: الفترات المتاحة في اللقطة فقط
  ready(): Promise<void>;
  /** نسخة للقراءة مربوطة بإشارة إلغاء: طلبات الرسم الذي تجاوزه رسم أحدث تتوقف ولا تُحمَّل على الخادم */
  scoped(signal: AbortSignal): Backend;
  preview?(): Promise<{ dash: Dashboard | null; car: VehicleView | null }>;
  loginDemo?(role: 'owner' | 'ops' | 'driver'): Promise<void>;
  login?(phone: string, password: string): Promise<void>;
  /** خروج المستخدم: يمسح الرمز محليًا ويلغيه في الخادم */
  logout(): void;
  /** يمسح الجلسة محليًا فقط (بعد 401 مثلًا، حين يكون الرمز مرفوضًا أصلًا) */
  dropSession(): void;
  hasSession(): boolean;
  me(): Promise<Me>;
  dashboard(p?: Period): Promise<Dashboard>;
  vehicle(id: number, p?: Period): Promise<VehicleView>;
  approvals(): Promise<Approvals>;
  decide(id: number, decision: 'approve' | 'reject', opts?: { note?: string; acknowledgeOverrun?: boolean; rev?: number }): Promise<{ id: number; status: string }>;
  driverHome(): Promise<DriverHome>;
  vehicles(p?: Period): Promise<Fleet>;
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
  generatedAt: Instant; periods: Period[];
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
  serverUrl = null;
  private snap: Snapshot | null = null;
  constructor(private url: string) {}
  scoped() { return this; }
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
  logout() { this.dropSession(); }
  dropSession() { sessionStorage.removeItem(DEMO_ROLE_KEY); }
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
  async vehicle(id: number, p?: Period) {
    const s = await this.data(); const r = this.role();
    if (r === 'driver') throw forbidden();
    const per = p ?? s.periods[0];
    // فترة خارج اللقطة: نفس رسالة اللوحة، لا «غير موجود» (السيارة موجودة والفترة هي غير المتاحة)
    if (!s.roles[r].dashboards[`${per.from}_${per.to}`]) throw new ApiError(400, 'DEMO_PERIOD', 'هذه الفترة غير متاحة في العرض التجريبي.', 'This period is not available in the demo.');
    const v = s.roles[r].vehicles[`${id}_${per.from}_${per.to}`];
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
  async vehicles(p?: Period): Promise<Fleet> { const d = await this.dashboard(p), per = { from: d.from, to: d.to }; return { ...per, items: await Promise.all(d.vehicles.map((v) => this.vehicle(v.id, per))) }; }
  /** التصفية هنا على اللقطة فقط لأنها صغيرة. في وضع API التصفية والصفحات في الخادم. */
  private async fleet() { const s = await this.data(), r = this.role(); if (r === 'driver') throw forbidden(); return s.roles[r].fleet; }
  async accidents(q: URLSearchParams) {
    const s = await this.data(), src = s.roles[this.role()].fleet.accidents, find = needle(q.get('q') ?? '').replace(/^#/, ''), v = Number(q.get('vehicle')) || 0;
    const base = src.items.filter((a) => (!v || a.vehicle.id === v) && (!find || needle([a.number, a.vehicle.code, a.vehicle.plate, a.place, a.driver ?? ''].join(' ')).includes(find)));
    const items = base.filter((a) => !q.get('status') || a.status === q.get('status'));
    return { items, page: 1, pages: 1, total: items.length, counts: Object.fromEntries(Object.keys(src.counts).map((k) => [k, base.filter((a) => a.status === k).length])) };
  }
  async accident(id: number) {
    const a = (await this.data()).roles[this.role()].fleet.accident[id];
    if (!a) throw new ApiError(404, 'NOT_FOUND', 'غير موجود في العرض.', 'Not in the demo data.');
    return a;
  }
  async documents(q: URLSearchParams) {
    const src = (await this.fleet()).documents, find = needle(q.get('q') ?? '');
    const base = src.items.filter((d) => (!q.get('type') || d.type === q.get('type')) && (!find || needle(`${d.code} ${d.plate}`).includes(find)));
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
const TOKEN_EXP_KEY = 'masar-token-exp';
const DEVICE_KEY = 'masar-device';
const badResponse = () => new ApiError(502, 'BAD_RESPONSE', 'وصل رد غير مفهوم من الخادم.', 'The server sent an unexpected response.');
/** الفترة التي حسب عليها الخادم يجب أن تكون يومين صحيحين، وإلا فالرد كله غير صالح */
function checked<T extends { from: Day; to: Day }>(d: T): T {
  if (!isDay(d.from) || !isDay(d.to)) throw badResponse();
  return d;
}
/** رسالة واضحة حسب رمز الحالة، لرد لم يكتبه خادم مسار نفسه (وسيط أمامه مثلًا) فلا يحمل رسالة. */
function byStatus(s: number, upload: boolean): [string, string] {
  if (s === 413) return upload ? ['الملفات أكبر من المسموح: حتى 6 ملفات، 8 ميجابايت للملف و24 ميجابايت للمجموع.', 'The files are too large: up to 6 files, 8 MB each and 24 MB in total.'] : ['حجم الطلب أكبر من المسموح.', 'The request is too large.'];
  if (s === 429) return ['محاولات كثيرة في وقت قصير. انتظر قليلًا ثم أعد المحاولة.', 'Too many requests in a short time. Wait a moment, then try again.'];
  if (s === 400 || s === 415 || s === 422) return ['البيانات المرسلة غير صحيحة. راجعها ثم أعد المحاولة.', 'The data sent is not valid. Check it and try again.'];
  if (s === 401) return ['سجّل الدخول من جديد.', 'Sign in again.'];
  if (s === 403) return ['غير مسموح لهذا الدور.', 'Not allowed for this role.'];
  if (s === 404) return ['غير موجود.', 'Not found.'];
  if (s === 409) return ['تغيّرت البيانات قبل وصول طلبك. حدّث الصفحة وراجعها.', 'The data changed before your request arrived. Reload and check it.'];
  return s >= 500 ? ['الخادم غير متاح الآن. أعد المحاولة بعد قليل.', 'The server is not available right now. Try again shortly.'] : ['حدث خطأ.', 'Something went wrong.'];
}
const range = (p?: Period) => (p ? `?${new URLSearchParams({ from: p.from, to: p.to })}` : '');

export class HttpBackend implements Backend {
  mode = 'api' as const;
  readonly serverUrl: string;
  private signal?: AbortSignal;
  constructor(base: string) { this.serverUrl = base.replace(/\/$/, ''); }
  periods() { return null; }
  async ready() {}
  scoped(signal: AbortSignal): Backend {
    const b = Object.create(this) as HttpBackend;
    b.signal = signal;
    return b;
  }
  private token() {
    const tok = sessionStorage.getItem(TOKEN_KEY);
    if (!tok) return null;
    // الرمز يعيش 8 ساعات في الخادم: تبويب مُستعاد بعد انتهائه لا يفتح جلسة
    const exp = Number(sessionStorage.getItem(TOKEN_EXP_KEY));
    if (exp && Date.now() >= exp) { this.dropSession(); return null; }
    return tok;
  }
  private async call<T>(path: string, init: RequestInit = {}, blob = false): Promise<T> {
    const h = new Headers(init.headers);
    const tok = this.token();
    if (tok) h.set('Authorization', `Bearer ${tok}`);
    if (init.body && !(init.body instanceof FormData)) h.set('Content-Type', 'application/json');
    let r: Response;
    try {
      r = await fetch(this.serverUrl + '/api/v1' + path, { ...init, headers: h, credentials: 'omit', mode: 'cors', signal: this.signal });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw new ApiError(0, 'ABORTED', 'أُلغي الطلب.', 'Request cancelled.');
      throw new ApiError(0, 'NETWORK', 'تعذر الاتصال بالخادم.', 'Could not reach the server.');
    }
    if (blob && r.ok) return (await r.blob()) as T;
    const body: unknown = await r.json().catch(() => null);
    if (!r.ok) {
      const e = (body as { error?: { code: string; ar: string; en: string } } | null)?.error;
      if (r.status === 401) this.dropSession();
      const [ar, en] = byStatus(r.status, init.body instanceof FormData);
      // 413 على الرفع: رسالة الخادم عامة، والمفيد للمستخدم هو الحدود نفسها
      const own = e?.ar && e.en && !(r.status === 413 && init.body instanceof FormData);
      throw new ApiError(r.status, e?.code ?? 'ERROR', own ? e.ar : ar, own ? e.en : en);
    }
    // رد ناجح بلا كائن JSON (صفحة وسيط مثلًا) ليس بيانات: لا نمرره للواجهة كأنه كائن فارغ
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw badResponse();
    return body as T;
  }
  async login(phone: string, password: string) {
    const dev = localStorage.getItem(DEVICE_KEY);
    const r = await this.call<{ token: string; device: string; expiresIn?: number }>('/auth/login', { method: 'POST', body: JSON.stringify({ phone, password }), headers: dev ? { 'X-Masar-Device': dev } : {} });
    if (typeof r.token !== 'string' || !r.token) throw badResponse();
    sessionStorage.setItem(TOKEN_KEY, r.token);
    if (typeof r.expiresIn === 'number' && r.expiresIn > 0) sessionStorage.setItem(TOKEN_EXP_KEY, String(Date.now() + r.expiresIn * 1000));
    else sessionStorage.removeItem(TOKEN_EXP_KEY);
    if (typeof r.device === 'string') localStorage.setItem(DEVICE_KEY, r.device);
  }
  logout() {
    const tok = this.token();
    this.dropSession();
    if (!tok) return;
    // الإلغاء في الخادم لا يوقف الواجهة: الجلسة المحلية مُسحت، وإن تعذر الاتصال ينتهي الرمز بمدته.
    // الجسم '{}' لأن الخادم يرفض أي POST بلا Content-Type: application/json.
    void fetch(this.serverUrl + '/api/v1/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: '{}', credentials: 'omit', mode: 'cors', keepalive: true }).catch(() => {});
  }
  dropSession() { sessionStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_EXP_KEY); }
  hasSession() { return !!this.token(); }
  me() { return this.call<Me>('/me'); }
  async dashboard(p?: Period) { return checked(await this.call<Dashboard>('/dashboard' + range(p))); }
  async vehicle(id: number, p?: Period) { return checked(await this.call<VehicleView>(`/vehicles/${id}${range(p)}`)); }
  approvals() { return this.call<Approvals>('/approvals'); }
  decide(id: number, decision: 'approve' | 'reject', opts: { note?: string; acknowledgeOverrun?: boolean; rev?: number } = {}) {
    return this.call<{ id: number; status: string }>(`/approvals/expenses/${id}`, { method: 'POST', body: JSON.stringify({ decision, ...opts }) });
  }
  driverHome() { return this.call<DriverHome>('/driver/home'); }
  async vehicles(p?: Period) {
    const f = checked(await this.call<Fleet>('/vehicles' + range(p)));
    if (!Array.isArray(f.items)) throw badResponse();
    return f;
  }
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
