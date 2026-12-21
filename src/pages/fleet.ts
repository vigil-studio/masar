import type { Dashboard } from '../api.js';
import { h, icon } from '../dom.js';
import { cars, cur, money, num, period as fmtPeriod, prose, sar, t, tl } from '../i18n.js';
import { detailLabel, fleetState, ordersLabel, stateLabel, type FleetState } from '../labels.js';
import { shell, type App } from '../shell.js';

type V = Dashboard['vehicles'][number];
const STATES: FleetState[] = ['working', 'available', 'reserved', 'stopped'];

/* ---------- قائمة السيارات: بحث + فلاتر حالة + فرز تعمل فعليًا ---------- */
type Sort = 'code' | 'cost' | 'perOrder' | 'state';
export function vehicleList(app: App, d: Dashboard, opts: { limit?: number; title?: boolean } = {}) {
  let q = sessionStorage.getItem('masar-q') ?? '';
  let filter: FleetState | 'all' = (sessionStorage.getItem('masar-f') as FleetState) || 'all';
  let sort: Sort = (sessionStorage.getItem('masar-s') as Sort) || 'code';
  const hasCost = !!d.totals;
  const counts = Object.fromEntries(STATES.map((s) => [s, d.vehicles.filter((v) => fleetState(v.opStatus, v.custody) === s).length])) as Record<FleetState, number>;

  const body = h('div', { class: `vlist ${hasCost ? '' : 'no-cost'}`, role: 'list' });
  const info = h('p', { class: 'list-info', 'aria-live': 'polite' });
  const searchInput = h('input', { type: 'search', value: q, placeholder: t('رقم، لوحة، موديل أو مندوب', 'Number, plate, model or driver'), 'aria-label': t('بحث في السيارات', 'Search vehicles'),
    oninput: (e: Event) => { q = (e.target as HTMLInputElement).value; sessionStorage.setItem('masar-q', q); draw(); } }) as HTMLInputElement;
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': t('تصفية حسب الحالة', 'Filter by status') });
  const drawChips = () => chips.replaceChildren(
    ...(['all', ...STATES] as const).map((s) => h('button', { type: 'button', class: `chip ${s !== 'all' ? 'st-' + s : ''}`, 'aria-pressed': filter === s ? 'true' : 'false',
      onclick: () => { filter = s; sessionStorage.setItem('masar-f', s); drawChips(); draw(); } },
      s !== 'all' ? h('i', { class: 'dot', 'aria-hidden': 'true' }) : null, s === 'all' ? t('الكل', 'All') : stateLabel(s), h('b', {}, String(s === 'all' ? d.vehicles.length : counts[s])))));
  const sortSel = h('select', { 'aria-label': t('ترتيب', 'Sort'), onchange: (e: Event) => { sort = (e.target as HTMLSelectElement).value as Sort; sessionStorage.setItem('masar-s', sort); draw(); } },
    ...([['code', t('رقم السيارة', 'Car number')], ['state', t('الحالة', 'Status')], ...(hasCost ? [['cost', t('الأعلى تكلفة', 'Highest cost')], ['perOrder', t('الأعلى لكل طلب', 'Highest per order')]] : [])] as [Sort, string][])
      .map(([v, l]) => h('option', { value: v, selected: sort === v }, l))) as HTMLSelectElement;
  if (!hasCost && (sort === 'cost' || sort === 'perOrder')) sort = 'code';

  const rank: Record<FleetState, number> = { stopped: 0, reserved: 1, working: 2, available: 3 };
  function draw() {
    const needle = q.trim().toLowerCase();
    let rows = d.vehicles.filter((v) => (filter === 'all' || fleetState(v.opStatus, v.custody) === filter) &&
      (!needle || [v.code, v.plate, v.make, v.model, v.custody?.driver ?? '', v.custody?.driverCode ?? ''].join(' ').toLowerCase().includes(needle)));
    rows = rows.sort((a, b) => sort === 'cost' ? (b.cost?.net ?? 0) - (a.cost?.net ?? 0)
      : sort === 'perOrder' ? (b.cost?.perOrder ?? -1) - (a.cost?.perOrder ?? -1)
      : sort === 'state' ? rank[fleetState(a.opStatus, a.custody)] - rank[fleetState(b.opStatus, b.custody)] || Number(a.code) - Number(b.code)
      : Number(a.code) - Number(b.code) || a.code.localeCompare(b.code));
    const shown = opts.limit ? rows.slice(0, opts.limit) : rows;
    info.textContent = shown.length === d.vehicles.length ? cars(d.vehicles.length) : t(`${num(shown.length)} من ${cars(d.vehicles.length)}`, `${num(shown.length)} of ${cars(d.vehicles.length)}`);
    body.replaceChildren(
      h('div', { class: 'vrow vhead', 'aria-hidden': 'true' },
        h('span', {}, t('السيارة', 'Vehicle')), h('span', {}, t('الحالة', 'Status')), h('span', {}, t('المندوب', 'Driver')),
        hasCost ? h('span', {}, t('تكلفة الفترة', 'Period cost')) : null, hasCost ? h('span', {}, t('لكل طلب', 'Per order')) : null, h('span', {})),
      ...(shown.length ? shown.map((v) => row(v, hasCost)) : [h('div', { class: 'empty' }, icon('Search'), h('p', {}, t('لا سيارات تطابق البحث أو الفلتر.', 'No vehicles match this search or filter.')),
        h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { q = ''; filter = 'all'; searchInput.value = ''; sessionStorage.removeItem('masar-q'); sessionStorage.setItem('masar-f', 'all'); drawChips(); draw(); } }, t('مسح الفلاتر', 'Clear filters')))]));
    body.classList.remove('swap'); void body.offsetWidth; body.classList.add('swap');
  }
  drawChips(); draw();
  return h('section', { class: 'panel list-panel', 'aria-labelledby': 'vl-title' },
    h('div', { class: 'panel-head' },
      h('h2', { id: 'vl-title' }, t('السيارات', 'Vehicles')), info,
      opts.limit && d.vehicles.length > opts.limit ? h('a', { href: '#/vehicles', class: 'link-more' }, t('كل السيارات', 'All vehicles'), icon('ChevronRight', { cls: 'flip', size: 16 })) : null),
    h('div', { class: 'toolbar' }, h('label', { class: 'field-search' }, icon('Search'), searchInput), chips, h('label', { class: 'sort' }, icon('ArrowUpDown'), sortSel)),
    body);
}

function row(v: V, hasCost: boolean) {
  const st = fleetState(v.opStatus, v.custody);
  const href = `#/vehicles/${v.id}`;
  const c = v.cost;
  return h('div', { class: `vrow st-${st}`, role: 'listitem' },
    h('a', { class: 'v-id', href, 'aria-label': t(`فتح السيارة ${v.code}`, `Open vehicle ${v.code}`) },
      h('span', { class: 'v-num' }, v.code),
      h('span', { class: 'v-meta' }, h('b', { dir: 'ltr' }, v.plate), h('small', {}, `${v.make} ${v.model}`))),
    h('span', { class: 'v-state' }, h('i', { class: 'dot', 'aria-hidden': 'true' }), detailLabel(v.opStatus, v.custody)),
    h('span', { class: 'v-driver' }, v.custody ? [h('b', {}, v.custody.driver), h('small', { dir: 'ltr' }, v.custody.driverCode ?? '')] : h('span', { class: 'none' }, t('بلا مندوب', 'Unassigned'))),
    hasCost ? h('span', { class: 'v-cost' }, c ? [h('b', {}, money(c.net)), ' ', h('small', {}, cur())] : '—') : null,
    hasCost ? h('span', { class: 'v-po' }, c && c.perOrder !== null ? [h('b', {}, money(c.perOrder)), h('small', {}, t(`${num(c.orders.matched)} طلب`, `${num(c.orders.matched)} orders`))] : h('small', { class: 'reason' }, c ? ordersLabel(c.orders.status) : '—')) : null,
    h('a', { class: 'v-open', href, tabindex: '-1', 'aria-hidden': 'true' }, h('span', {}, t('فتح', 'Open')), icon('ChevronRight', { cls: 'flip', size: 16 })));
}

/* ---------- لوحة المالك/التشغيل ---------- */
export function dashboardPage(app: App, d: Dashboard) {
  const counts = Object.fromEntries(STATES.map((s) => [s, d.vehicles.filter((v) => fleetState(v.opStatus, v.custody) === s)])) as Record<FleetState, V[]>;
  const total = d.vehicles.length;

  // الأسطول: شريط اللوحات (كل سيارة خلية) + توزيع
  const fleet = h('section', { class: 'panel fleet', 'aria-labelledby': 'f-title' },
    h('div', { class: 'panel-head' }, h('h2', { id: 'f-title' }, t('الأسطول الآن', 'Fleet right now'))),
    h('div', { class: 'fleet-figure' },
      h('b', { class: 'big' }, num(counts.working.length)), h('span', { class: 'of' }, t(`من ${cars(total)} تعمل الآن`, `of ${cars(total)} working now`))),
    h('div', { class: 'distr', role: 'img', 'aria-label': STATES.map((s) => `${stateLabel(s)} ${counts[s].length}`).join('، ') },
      STATES.filter((s) => counts[s].length).map((s) => h('span', { class: `seg-${s}`, style: `flex:${counts[s].length}` }))),
    h('ul', { class: 'legend' }, STATES.map((s) => h('li', { class: `st-${s}` }, h('i', { class: 'dot' }), stateLabel(s), h('b', {}, num(counts[s].length))))),
    h('div', { class: 'plates', 'aria-label': t('كل السيارات حسب الحالة', 'All cars by status') },
      d.vehicles.map((v) => { const s = fleetState(v.opStatus, v.custody); return h('a', { href: `#/vehicles/${v.id}`, class: `plate st-${s}`, title: `${v.code} · ${detailLabel(v.opStatus, v.custody)}` }, h('b', {}, v.code), h('i', { class: 'dot' })); })));

  // المال
  const money_ = d.totals ? moneyBlock(app, d) : null;

  // يحتاج إجراء: مرتب بالأهمية
  const acts: { sev: 'high' | 'mid'; text: string; href: string; icon: 'ClipboardCheck' | 'TriangleAlert' | 'CarFront' | 'Gauge' | 'FileText' }[] = [];
  if (app.me.kind === 'OWNER' && d.totals?.pending.count) acts.push({ sev: 'high', icon: 'ClipboardCheck', href: '#/approvals', text: t(`${d.totals.pending.count} مصروف بانتظار اعتمادك`, `${d.totals.pending.count} expenses awaiting your approval`) });
  for (const a of [...d.alerts].sort((x, y) => (x.severity === 'high' ? 0 : 1) - (y.severity === 'high' ? 0 : 1)))
    acts.push({ sev: a.severity, href: a.vehicleId ? `#/vehicles/${a.vehicleId}` : '#/dashboard', text: prose(tl(a)), icon: a.kind === 'UNUSABLE' ? 'TriangleAlert' : a.kind === 'CONTRACT_END' ? 'FileText' : a.kind === 'ODOMETER_STALE' ? 'Gauge' : 'CarFront' });
  const action = h('section', { class: 'panel todo', 'aria-labelledby': 'a-title' },
    h('div', { class: 'panel-head' }, h('h2', { id: 'a-title' }, t('يحتاج إجراء', 'Needs action')), h('span', { class: 'count-pill' }, num(acts.length))),
    acts.length ? h('ol', { class: 'todo-list' }, acts.slice(0, 6).map((a) => h('li', { class: a.sev }, h('a', { href: a.href }, icon(a.icon, { size: 17 }), h('span', {}, a.text), icon('ChevronRight', { cls: 'flip chev', size: 15 })))))
      : h('p', { class: 'muted' }, t('لا شيء ينتظر الآن.', 'Nothing waiting right now.')),
    acts.length > 6 ? h('p', { class: 'muted small' }, t(`و${acts.length - 6} أخرى في التنبيهات`, `and ${acts.length - 6} more in alerts`)) : null);

  return shell(app, '#/dashboard', { title: t('لوحة الأسطول', 'Fleet overview'), sub: fmtPeriod(d), period: true },
    h('div', { class: `overview ${money_ ? '' : 'no-money'}` }, fleet, money_, action),
    vehicleList(app, d));
}

function moneyBlock(app: App, d: Dashboard) {
  // التفصيل من مجموع سيارات الفترة (المعتمد فقط، كما يحسبه الخادم)
  const sum = { rent: 0, fuel: 0, repair: 0, other: 0, settlements: 0 };
  for (const v of d.vehicles) if (v.cost) { sum.rent += v.cost.rent; sum.fuel += v.cost.fuel; sum.repair += v.cost.repair; sum.other += v.cost.other; sum.settlements += v.cost.settlements; }
  const parts = [
    { k: 'rent', ar: 'الإيجار', en: 'Rent', v: sum.rent },
    { k: 'fuel', ar: 'الوقود', en: 'Fuel', v: sum.fuel },
    { k: 'repair', ar: 'الإصلاح', en: 'Repair', v: sum.repair },
    { k: 'other', ar: 'أخرى', en: 'Other', v: sum.other },
  ];
  const gross = parts.reduce((a, p) => a + p.v, 0);
  const tot = d.totals!;
  return h('section', { class: 'panel money', 'aria-labelledby': 'm-title' },
    h('div', { class: 'panel-head' }, h('h2', { id: 'm-title' }, t('صافي التكلفة المعتمدة', 'Approved net cost'))),
    h('div', { class: 'money-figure' }, h('b', { class: 'big' }, money(tot.net)), h('span', {}, cur())),
    h('p', { class: 'money-note' }, t('شامل الضريبة، بعد التسويات', 'VAT included, after settlements')),
    gross > 0 ? h('div', { class: 'stack', role: 'img', 'aria-label': parts.map((p) => `${t(p.ar, p.en)} ${money(p.v)}`).join('، ') }, parts.filter((p) => p.v > 0).map((p) => h('span', { class: `c-${p.k}`, style: `flex:${p.v}` }))) : null,
    h('ul', { class: 'breakdown' }, parts.map((p) => h('li', { class: `c-${p.k}` }, h('i', {}), h('span', {}, t(p.ar, p.en)), h('b', {}, money(p.v)))),
      sum.settlements ? h('li', { class: 'settle' }, h('i', {}), h('span', {}, t('تسويات مخصومة', 'Settlements deducted')), h('b', {}, '−' + money(sum.settlements))) : null),
    tot.pending.count ? h('a', { class: 'pending-line', href: app.me.kind === 'OWNER' ? '#/approvals' : '#/dashboard' },
      icon('Clock', { size: 16 }), h('span', {}, t(`${num(tot.pending.count)} معلّق غير محسوب: `, `${num(tot.pending.count)} pending, not counted: `), h('b', {}, sar(tot.pending.amount)))) : null);
}

export function vehiclesPage(app: App, d: Dashboard) {
  return shell(app, '#/vehicles', { title: t('السيارات', 'Vehicles'), sub: fmtPeriod(d), period: true }, vehicleList(app, d));
}
