import { ApiError, DemoBackend, HttpBackend, type Backend, type Cost, type Custody, type Me, type Period } from './api.js';

/* ---------- الإعداد ---------- */
declare global { interface Window { MASAR_CONFIG?: { apiBase?: string } } }
const API_BASE = (window.MASAR_CONFIG?.apiBase ?? '').trim();
const backend: Backend = API_BASE ? new HttpBackend(API_BASE) : new DemoBackend('./demo-data.json');
const isDemo = backend.mode === 'demo';

/* ---------- اللغة ---------- */
type Lang = 'ar' | 'en';
let lang: Lang = (localStorage.getItem('masar-lang') as Lang) === 'en' ? 'en' : 'ar';
const t = (ar: string, en: string) => (lang === 'ar' ? ar : en);
function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = t('مسار | MASAR by VIGIL', 'MASAR by VIGIL');
}

/* ---------- عناصر DOM (بلا innerHTML للبيانات) ---------- */
type Child = Node | string | number | null | undefined | false | Child[];
function h(tag: string, attrs: Record<string, string | boolean | ((e: Event) => void) | undefined> = {}, ...children: Child[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  const add = (c: Child) => {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  children.forEach(add);
  return el;
}

/* ---------- تنسيق ---------- */
const num = new Intl.NumberFormat('en-US');
const sar = (halalas: number) => `${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(halalas / 100)} ${t('ر.س', 'SAR')}`;
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDay(d: string) { const [y, m, dd] = d.split('-').map(Number); return lang === 'ar' ? `${dd} ${MONTHS_AR[m - 1]} ${y}` : `${MONTHS_EN[m - 1]} ${dd}, ${y}`; }
function periodLabel(p: Period) { return `${fmtDay(p.from)} – ${fmtDay(p.to)}`; }
const OP: Record<string, [string, string, string]> = {
  ACTIVE: ['تعمل', 'Active', 'ok'], STOPPED: ['متوقفة', 'Stopped', 'bad'], IN_REPAIR: ['قيد الإصلاح', 'In repair', 'warn'], OUT_OF_SERVICE: ['خارج الخدمة', 'Out of service', 'bad'],
};
const CUS: Record<string, [string, string, string]> = {
  PENDING_PICKUP: ['بانتظار الاستلام', 'Pending pickup', 'warn'], ACTIVE: ['مع مندوب', 'With driver', 'orange'], RETURN_REQUESTED: ['طلب تسليم', 'Return requested', 'warn'],
};
const ORD: Record<string, [string, string]> = {
  OK: ['مكتمل', 'Complete'], NO_ORDERS: ['لا توجد طلبات', 'No orders'], NO_REPORT: ['لا يوجد تقرير طلبات', 'No orders report'], INCOMPLETE: ['بيانات غير كافية', 'Insufficient data'],
};
function badge(map: Record<string, [string, string, string]>, k: string) { const v = map[k]; return h('span', { class: `badge ${v?.[2] ?? ''}` }, v ? t(v[0], v[1]) : k); }
function vehicleStatus(op: string, c: Custody) { return op !== 'ACTIVE' ? badge(OP, op) : c ? badge(CUS, c.status) : h('span', { class: 'badge ok' }, t('متاحة', 'Available')); }

/* ---------- الحالة والتوجيه ---------- */
let me: Me | null = null;
let period: Period | null = null;
const root = document.getElementById('app')!;
function go(hash: string) { if (location.hash === hash) render(); else location.hash = hash; }
window.addEventListener('hashchange', () => render());

function demoBanner() {
  return isDemo
    ? h('div', { class: 'demo-strip', role: 'note' },
        h('b', {}, t('عرض تجريبي', 'Demo')), ' — ',
        t('بيانات مصطنعة بالكامل، والوظائف المتصلة بالخادم (الاعتماد، الحفظ، الاستيراد، التصدير) غير مفعّلة هنا.', 'Fully synthetic data. Server functions (approvals, saving, import, export) are not active here.'))
    : null;
}
function langButton() {
  return h('button', { class: 'btn ghost small', type: 'button', onclick: () => { lang = lang === 'ar' ? 'en' : 'ar'; localStorage.setItem('masar-lang', lang); applyLang(); render(); } }, lang === 'ar' ? 'English' : 'العربية');
}
function errorBox(e: unknown) {
  const err = e instanceof ApiError ? e : new ApiError(0, 'ERR', 'حدث خطأ غير متوقع.', 'Unexpected error.');
  return h('div', { class: 'notice bad', role: 'alert' }, t(err.ar, err.en));
}

function shell(active: string, ...content: Child[]) {
  if (!me) return h('div');
  const links: [string, string, string][] =
    me.kind === 'DRIVER' ? [['#/driver', 'سيارتي', 'My vehicle']]
    : me.kind === 'OWNER' ? [['#/dashboard', 'لوحة الأسطول', 'Fleet'], ['#/approvals', 'الاعتمادات', 'Approvals']]
    : [['#/dashboard', 'لوحة الأسطول', 'Fleet']];
  return h('div', { class: 'shell' },
    h('a', { class: 'skip', href: '#main', onclick: (e: Event) => { e.preventDefault(); document.getElementById('main')?.focus(); } }, t('تخطَّ إلى المحتوى', 'Skip to content')),
    h('header', { class: 'top' },
      h('div', { class: 'brand' }, h('i', { 'aria-hidden': 'true' }), h('b', {}, t('مسار', 'MASAR')), h('span', {}, 'by VIGIL')),
      h('nav', { class: 'nav', 'aria-label': t('التنقل', 'Navigation') },
        links.map(([href, ar, en]) => h('a', { href, 'aria-current': active === href ? 'page' : undefined }, t(ar, en)))),
      h('div', { class: 'who' },
        h('span', { class: 'who-name' }, me.user.name, ' · ', t(me.roleName.ar, me.roleName.en)),
        langButton(),
        h('button', { class: 'btn ghost small', type: 'button', onclick: () => { backend.logout(); me = null; go('#/login'); } }, t('خروج', 'Sign out')))),
    demoBanner(),
    h('div', { class: 'company' }, t(me.company.name, me.company.nameEn)),
    h('main', { id: 'main', tabindex: '-1' }, content));
}

/* ---------- الصفحات ---------- */
function loginPage() {
  const side = h('section', { class: 'login-hero' },
    h('div', { class: 'brand light' }, h('i', { 'aria-hidden': 'true' }), h('b', {}, t('مسار', 'MASAR')), h('span', {}, 'by VIGIL')),
    h('h1', {}, t('اعرف حالة كل سيارة وكم تكلّفك، من لوحة واحدة.', 'Know where every car is and what it costs, in one place.')),
    h('p', {}, t('منصة مراقبة سيارات التوصيل وتكاليفها: العهدة، والحالة، والبلاغات، والمصاريف المعتمدة لكل سيارة.', 'Delivery fleet monitoring: custody, status, issues and approved costs per vehicle.')),
    langButton());
  let panel: HTMLElement;
  if (isDemo) {
    const pick = (role: 'owner' | 'ops' | 'driver') => async () => {
      try { await backend.loginDemo!(role); me = await backend.me(); go(me.kind === 'DRIVER' ? '#/driver' : '#/dashboard'); }
      catch (e) { panel.append(errorBox(e)); }
    };
    panel = h('section', { class: 'login-panel' },
      h('h2', {}, t('جرّب العرض', 'Try the demo')),
      h('p', { class: 'muted' }, t('عرض تجريبي ببيانات مصطنعة. لا توجد كلمات مرور هنا؛ اختر الدور الذي تريد رؤيته.', 'A demo with synthetic data. No passwords here; pick the role you want to see.')),
      h('div', { class: 'roles' },
        h('button', { class: 'role-card', type: 'button', onclick: pick('owner') }, h('b', {}, t('المالك', 'Owner')), h('span', {}, t('التكاليف، الاعتمادات، تكلفة الطلب', 'Costs, approvals, cost per order'))),
        h('button', { class: 'role-card', type: 'button', onclick: pick('ops') }, h('b', {}, t('مسؤول التشغيل', 'Operations')), h('span', {}, t('الأسطول والعهد، بلا صلاحية اعتماد', 'Fleet and custody, no approval rights'))),
        h('button', { class: 'role-card', type: 'button', onclick: pick('driver') }, h('b', {}, t('المندوب', 'Driver')), h('span', {}, t('سيارته فقط', 'Their own vehicle only')))),
      h('p', { class: 'fine' }, t('الصلاحيات الحقيقية تُفرض في الخادم الخاص، وليس في هذا العرض.', 'Real permissions are enforced by the private server, not by this demo.')));
  } else {
    const msg = h('div');
    const phone = h('input', { name: 'phone', inputmode: 'numeric', autocomplete: 'username', required: true, placeholder: '05XXXXXXXX', dir: 'ltr' }) as HTMLInputElement;
    const pw = h('input', { name: 'password', type: 'password', autocomplete: 'current-password', required: true, dir: 'ltr' }) as HTMLInputElement;
    const btn = h('button', { class: 'btn primary', type: 'submit' }, t('دخول', 'Sign in')) as HTMLButtonElement;
    panel = h('section', { class: 'login-panel' },
      h('h2', {}, t('تسجيل الدخول', 'Sign in')),
      h('form', { onsubmit: async (e: Event) => {
        e.preventDefault(); btn.disabled = true; msg.replaceChildren();
        try { await backend.login!(phone.value, pw.value); pw.value = ''; me = await backend.me(); go(me.kind === 'DRIVER' ? '#/driver' : '#/dashboard'); }
        catch (err) { msg.replaceChildren(errorBox(err)); } finally { btn.disabled = false; }
      } },
        h('label', { class: 'field' }, h('span', {}, t('رقم الجوال', 'Mobile number')), phone),
        h('label', { class: 'field' }, h('span', {}, t('كلمة المرور', 'Password')), pw),
        btn, msg));
  }
  return h('div', { class: 'login' }, side, panel);
}

function periodPicker(current: Period, onPick: (p: Period) => void) {
  const avail = backend.periods();
  if (avail) {
    return h('div', { class: 'seg', role: 'group', 'aria-label': t('الفترة', 'Period') },
      avail.map((p) => h('button', { type: 'button', class: p.from === current.from ? 'on' : '', 'aria-pressed': p.from === current.from ? 'true' : 'false', onclick: () => onPick(p) }, periodLabel(p))));
  }
  const f = h('input', { type: 'date', value: current.from, 'aria-label': t('من', 'From') }) as HTMLInputElement;
  const to = h('input', { type: 'date', value: current.to, 'aria-label': t('إلى', 'To') }) as HTMLInputElement;
  return h('form', { class: 'seg', onsubmit: (e: Event) => { e.preventDefault(); onPick({ from: f.value, to: to.value }); } }, f, '→', to, h('button', { class: 'btn small', type: 'submit' }, t('عرض', 'Show')));
}

function costLabel() { return t('تكلفة السيارة لكل طلب، قبل أجور المناديب، شامل الضريبة', 'Vehicle cost per order, before driver pay, VAT included'); }
function perOrderText(c: Cost | null) { return c && c.perOrder !== null ? sar(c.perOrder) : '—'; }

async function dashboardPage() {
  const d = await backend.dashboard(period ?? undefined);
  period = { from: d.from, to: d.to };
  return shell('#/dashboard',
    h('div', { class: 'head' },
      h('div', {}, h('h1', {}, t('لوحة الأسطول', 'Fleet')), h('p', { class: 'muted' }, periodLabel(period))),
      periodPicker(period, (p) => { period = p; render(); })),
    h('div', { class: 'kpis' },
      h('div', { class: 'kpi dark' }, h('span', {}, t('حالة الأسطول', 'Fleet status')), h('b', {}, `${d.fleet.working} / ${d.fleet.total}`),
        h('small', {}, t(`عاملة · ${d.fleet.available} متاحة · ${d.fleet.stopped} متوقفة`, `working · ${d.fleet.available} available · ${d.fleet.stopped} stopped`))),
      d.totals && h('div', { class: 'kpi' }, h('span', {}, t('صافي التكلفة المعتمدة', 'Approved net cost')), h('b', {}, sar(d.totals.net)), h('small', {}, t('شامل الضريبة · بعد التسويات', 'VAT incl. · after settlements'))),
      d.totals && h('div', { class: 'kpi' }, h('span', {}, t('بانتظار الاعتماد', 'Awaiting approval')), h('b', {}, num.format(d.totals.pending.count)), h('small', {}, t('غير محسوب: ', 'Not counted: '), sar(d.totals.pending.amount))),
      h('div', { class: 'kpi' }, h('span', {}, t('تنبيهات', 'Alerts')), h('b', {}, num.format(d.alerts.length)), h('small', {}, t(`${d.alerts.filter((a) => a.severity === 'high').length} عاجلة`, `${d.alerts.filter((a) => a.severity === 'high').length} urgent`)))),
    h('div', { class: 'grid2' },
      h('section', { class: 'card' },
        h('h2', {}, t('السيارات', 'Vehicles')),
        h('div', { class: 'table-wrap' }, h('table', {},
          h('thead', {}, h('tr', {}, [t('السيارة', 'Vehicle'), t('الحالة', 'Status'), t('المندوب', 'Driver'), ...(d.totals ? [t('تكلفة الفترة', 'Period cost'), t('لكل طلب', 'Per order')] : [])].map((c) => h('th', { scope: 'col' }, c)))),
          h('tbody', {}, d.vehicles.map((v) => h('tr', {},
            h('td', {}, h('a', { class: 'vlink', href: `#/vehicles/${v.id}` }, h('span', { class: 'vcode' }, v.code), h('small', { dir: 'ltr' }, v.plate))),
            h('td', {}, vehicleStatus(v.opStatus, v.custody)),
            h('td', {}, v.custody?.driver ?? '—'),
            d.totals && h('td', { class: 'num' }, v.cost ? sar(v.cost.net) : '—'),
            d.totals && h('td', { class: 'num' }, v.cost?.perOrder != null ? sar(v.cost.perOrder) : h('span', { class: 'muted' }, v.cost ? t(ORD[v.cost.orders.status][0], ORD[v.cost.orders.status][1]) : '—')))))))),
      h('section', { class: 'card' },
        h('h2', {}, t('التنبيهات', 'Alerts')),
        d.alerts.length ? h('ul', { class: 'alerts' }, d.alerts.map((a) => h('li', { class: a.severity }, t(a.ar, a.en)))) : h('p', { class: 'muted' }, t('لا تنبيهات', 'No alerts')))));
}

async function vehiclePage(id: number) {
  if (!period) { const d = await backend.dashboard(); period = { from: d.from, to: d.to }; }
  const p = period;
  const v = await backend.vehicle(id, p);
  const c = v.cost;
  return shell('#/dashboard',
    h('p', {}, h('a', { href: '#/dashboard' }, t('← لوحة الأسطول', '← Fleet'))),
    h('div', { class: 'head' },
      h('div', {}, h('h1', {}, t('السيارة ', 'Vehicle '), v.vehicle.code), h('p', { class: 'muted', dir: 'auto' }, `${v.vehicle.plate} · ${v.vehicle.make} ${v.vehicle.model} ${v.vehicle.year}`)),
      periodPicker(p, (np) => { period = np; render(); })),
    h('div', { class: 'kpis' },
      h('div', { class: 'kpi' }, h('span', {}, t('الحالة', 'Status')), h('b', { class: 'small-b' }, vehicleStatus(v.vehicle.opStatus, v.custody)), h('small', {}, v.custody ? `${v.custody.driver} (${v.custody.driverCode ?? ''})` : t('بلا عهدة', 'No custody'))),
      h('div', { class: 'kpi' }, h('span', {}, t('آخر قراءة عداد', 'Last odometer')), h('b', {}, v.odometer ? `${num.format(v.odometer.value)} ${t('كم', 'km')}` : '—'), h('small', {}, v.odometer ? fmtDay(v.odometer.at.slice(0, 10)) : '')),
      c && h('div', { class: 'kpi dark', 'data-testid': 'per-order' }, h('span', {}, costLabel()), h('b', {}, perOrderText(c)),
        h('small', {}, c.perOrder !== null ? `${sar(c.net)} ÷ ${num.format(c.orders.matched)} ${t('طلب مطابق', 'matched orders')}` : t(ORD[c.orders.status][0], ORD[c.orders.status][1])))),
    c ? h('section', { class: 'card' },
      h('h2', {}, t('تفصيل التكلفة المعتمدة', 'Approved cost breakdown'), ' · ', h('span', { class: 'muted' }, periodLabel(p))),
      h('table', { class: 'breakdown' }, h('tbody', {},
        ([['الإيجار', 'Rent', c.rent], ['الوقود', 'Fuel', c.fuel], ['الإصلاح', 'Repair', c.repair], ['مصاريف أخرى', 'Other', c.other], ['تسويات مخصومة', 'Settlements deducted', c.settlements ? -c.settlements : 0]] as [string, string, number][])
          .map(([ar, en, n]) => h('tr', {}, h('th', { scope: 'row' }, t(ar, en)), h('td', { class: 'num' }, sar(n)))),
        h('tr', { class: 'total' }, h('th', { scope: 'row' }, t('الصافي', 'Net')), h('td', { class: 'num' }, sar(c.net))))),
      c.pending.count > 0 && h('p', { class: 'notice warn' }, t(`غير محسوب: ${c.pending.count} مصروف بانتظار الاعتماد (`, `Not counted: ${c.pending.count} expenses awaiting approval (`), sar(c.pending.amount), ')'),
      c.orders.reasons.length > 0 && h('ul', { class: 'muted' }, c.orders.reasons.map((r) => h('li', {}, t(r.ar, r.en)))))
    : h('section', { class: 'card' }, h('p', { class: 'muted' }, t('لا تملك صلاحية عرض التكاليف.', 'You do not have permission to view costs.'))));
}

async function approvalsPage() {
  const a = await backend.approvals();
  return shell('#/approvals',
    h('div', { class: 'head' }, h('div', {}, h('h1', {}, t('الاعتمادات', 'Approvals')),
      h('p', { class: 'muted' }, t('لا شيء يدخل التكلفة قبل اعتماد المالك. القرار يُنفَّذ ويُتحقق منه في الخادم.', 'Nothing counts as cost before the owner approves. The decision is executed and checked on the server.')))),
    isDemo && h('p', { class: 'notice info' }, t('في هذا العرض تظهر القائمة فقط. أزرار الاعتماد تحتاج الخادم الخاص، وهو غير متصل هنا.', 'In this demo the list is view-only. Approval buttons need the private server, which is not connected here.')),
    (a.otherPending.estimates + a.otherPending.settlements) > 0 && h('p', { class: 'muted' }, t(`وأيضًا: ${a.otherPending.estimates} تقدير إصلاح و${a.otherPending.settlements} تسوية في المنصة الكاملة.`, `Also: ${a.otherPending.estimates} repair estimates and ${a.otherPending.settlements} settlements in the full platform.`)),
    h('section', { class: 'card' },
      a.expenses.length === 0 ? h('p', { class: 'muted' }, t('لا يوجد ما ينتظر اعتمادك', 'Nothing awaiting your approval'))
      : h('ul', { class: 'appr' }, a.expenses.map((e) => {
          const out = h('div');
          const ack = e.overrun ? h('input', { type: 'checkbox', id: `ack-${e.id}` }) as HTMLInputElement : null;
          const note = h('input', { placeholder: t('سبب الرفض', 'Rejection reason'), 'aria-label': t('سبب الرفض', 'Rejection reason') }) as HTMLInputElement;
          const act = (decision: 'approve' | 'reject') => async () => {
            out.replaceChildren();
            try { const r = await backend.decide(e.id, decision, note.value, ack?.checked); out.replaceChildren(h('div', { class: 'notice ok', role: 'status' }, r.status === 'APPROVED' ? t('تم الاعتماد.', 'Approved.') : t('تم الرفض.', 'Rejected.'))); setTimeout(render, 900); }
            catch (err) { out.replaceChildren(errorBox(err)); }
          };
          return h('li', {},
            h('div', { class: 'appr-main' },
              h('b', {}, t(e.category.ar, e.category.en), e.vehicle ? ` · ${t('السيارة', 'Vehicle')} ${e.vehicle}` : ''),
              h('span', { class: 'muted', dir: 'auto' }, e.description),
              h('small', { class: 'muted' }, `${fmtDay(e.serviceStart)} – ${fmtDay(e.serviceEnd)}`)),
            h('div', { class: 'appr-amt' }, h('b', {}, sar(e.total)), h('small', { class: 'muted' }, `${sar(e.net)} + ${t('ضريبة', 'VAT')} ${sar(e.vat)}`)),
            h('div', { class: 'appr-act' },
              e.overrun && h('label', { class: 'check', for: `ack-${e.id}` }, ack, ' ', t(`أوافق صراحة على تجاوز التقدير (${e.estimate != null ? sar(e.estimate) : '—'})`, `I explicitly approve exceeding the estimate (${e.estimate != null ? sar(e.estimate) : '—'})`)),
              h('div', { class: 'row' },
                h('button', { class: 'btn primary small', type: 'button', disabled: isDemo, 'aria-disabled': isDemo ? 'true' : undefined, title: isDemo ? t('يتطلب الخادم الخاص', 'Requires the private server') : undefined, onclick: act('approve') }, t('اعتماد', 'Approve')),
                note,
                h('button', { class: 'btn danger small', type: 'button', disabled: isDemo, onclick: act('reject') }, t('رفض', 'Reject'))),
              out));
        }))));
}

async function driverPage() {
  const d = await backend.driverHome();
  return shell('#/driver',
    h('h1', {}, t('سيارتي', 'My vehicle')),
    d.custody ? h('section', { class: 'card drv' },
      h('div', { class: 'drv-top' }, h('span', { class: 'muted' }, t('سيارتي', 'My vehicle')), badge(CUS, d.custody.status)),
      h('div', { class: 'drv-code', 'data-testid': 'my-car' }, d.custody.vehicle.code),
      h('p', { class: 'muted', dir: 'auto' }, `${d.custody.vehicle.plate} · ${d.custody.vehicle.make} ${d.custody.vehicle.model}`),
      d.odometer && h('p', {}, t('آخر قراءة عداد: ', 'Last odometer: '), h('b', {}, num.format(d.odometer.value)), ` · ${fmtDay(d.odometer.at.slice(0, 10))}`))
    : h('section', { class: 'card' }, h('p', {}, t('لا توجد سيارة بعهدتك الآن.', 'No vehicle in your custody right now.'))),
    h('section', { class: 'card' }, h('p', {}, t('بلاغاتي المفتوحة: ', 'My open issues: '), h('b', {}, num.format(d.openIssues)))),
    h('p', { class: 'notice info' }, isDemo
      ? t('تحديث العداد، ورفع البلاغات، وطلب التسليم تعمل في المنصة الكاملة المتصلة بالخادم، وليست مفعّلة في هذا العرض.', 'Updating the odometer, reporting issues and requesting a return work on the full platform connected to the server, not in this demo.')
      : t('تحديث العداد ورفع البلاغات متاحة في تطبيق المندوب على الخادم.', 'Odometer updates and issue reports are available in the driver app on the server.')));
}

/* ---------- العرض ---------- */
let seq = 0;
async function render() {
  const my = ++seq;
  applyLang();
  const hash = location.hash || '#/login';
  try {
    if (hash === '#/login' || !backend.hasSession()) {
      if (backend.hasSession() && hash === '#/login') { me = await backend.me(); return go(me.kind === 'DRIVER' ? '#/driver' : '#/dashboard'); }
      me = null;
      root.replaceChildren(loginPage());
      if (hash !== '#/login') history.replaceState(null, '', '#/login');
      return;
    }
    me ??= await backend.me();
    let view: HTMLElement;
    const m = /^#\/vehicles\/(\d+)$/.exec(hash);
    if (hash === '#/dashboard' && me.kind !== 'DRIVER') view = await dashboardPage();
    else if (m && me.kind !== 'DRIVER') view = await vehiclePage(Number(m[1]));
    else if (hash === '#/approvals') view = await approvalsPage();
    else if (hash === '#/driver') view = await driverPage();
    else return go(me.kind === 'DRIVER' ? '#/driver' : '#/dashboard');
    if (my !== seq) return;
    root.replaceChildren(view);
    document.getElementById('main')?.focus({ preventScroll: true });
  } catch (e) {
    if (my !== seq) return;
    if (e instanceof ApiError && e.status === 401) { backend.logout(); me = null; root.replaceChildren(loginPage()); return; }
    root.replaceChildren(me ? shell('', errorBox(e)) : h('div', { class: 'pad' }, errorBox(e)));
  }
}
render();
