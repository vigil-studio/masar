import type { Dashboard } from '../api.js';
import { h, icon, svg, type Child } from '../dom.js';
import { cars, cur, dateTime, day, money, num, period as fmtPeriod, t } from '../i18n.js';
import { custodyLabel, detailLabel, fleetState, opLabel, ordersLabel, stateLabel, type FleetState } from '../labels.js';
import { can, drawer, shell, type App } from '../shell.js';
import { parts, stack } from './common.js';

type V = Dashboard['vehicles'][number];
const STATES: FleetState[] = ['working', 'available', 'reserved', 'stopped'];
type Sort = 'code' | 'cost' | 'perOrder' | 'state';
type View = 'list' | 'map';

/** يحدّث معاملات الرابط دون إعادة رسم الصفحة (للمشاركة والرجوع) */
function setQuery(app: App, patch: Record<string, string | null>) {
  for (const [k, v] of Object.entries(patch)) { if (v === null || v === '' || v === 'all' && k === 'status') app.query.delete(k); else app.query.set(k, v); }
  const qs = app.query.toString();
  history.replaceState(null, '', `#/vehicles${qs ? '?' + qs : ''}`);
}

/* ---------- الأسطول: سطح واحد فيه تبويبات الحالة، ثم البحث والترتيب، ثم الصفوف أو الخريطة ---------- */
export function fleetPage(app: App, d: Dashboard) {
  const qp = app.query;
  let q = qp.get('q') ?? '';
  let filter = (STATES as string[]).includes(qp.get('status') ?? '') ? (qp.get('status') as FleetState) : 'all';
  const hasCost = !!d.totals;
  const hasPO = d.vehicles.some((v) => v.cost && v.cost.perOrder !== null);
  let sort: Sort = (['code', 'cost', 'perOrder', 'state'] as Sort[]).includes(qp.get('sort') as Sort) ? (qp.get('sort') as Sort) : 'code';
  if (!hasCost && (sort === 'cost' || sort === 'perOrder') || !hasPO && sort === 'perOrder') sort = 'code';
  let view: View = qp.get('view') === 'map' && can(app, 'map.view') ? 'map' : 'list';
  const count = (s: FleetState) => d.vehicles.filter((v) => fleetState(v.opStatus, v.custody) === s).length;

  const stage = h('div');
  const info = h('p', { class: 'f-info', 'aria-live': 'polite' });
  const search = h('input', { type: 'search', value: q, placeholder: t('رقم، لوحة، موديل أو مندوب', 'Number, plate, model or driver'), 'aria-label': t('بحث في السيارات', 'Search vehicles'),
    oninput: (e: Event) => { q = (e.target as HTMLInputElement).value; setQuery(app, { q: q.trim() || null }); draw(); } }) as HTMLInputElement;
  const filters = h('div', { class: 'filters', role: 'group', 'aria-label': t('تصفية حسب الحالة', 'Filter by status') });
  const drawFilters = () => filters.replaceChildren(...(['all', ...STATES] as const).map((s) =>
    h('button', { type: 'button', class: `flt ${s !== 'all' ? 'st-' + s : ''}`, 'aria-pressed': filter === s ? 'true' : 'false',
      onclick: () => { filter = s; setQuery(app, { status: s }); drawFilters(); draw(); } },
      s !== 'all' ? h('i', { class: 'dot', 'aria-hidden': 'true' }) : null, s === 'all' ? t('الكل', 'All') : stateLabel(s), h('b', {}, num(s === 'all' ? d.vehicles.length : count(s))))));
  const sortSel = h('select', { onchange: (e: Event) => { sort = (e.target as HTMLSelectElement).value as Sort; setQuery(app, { sort: sort === 'code' ? null : sort }); draw(); } },
    ...([['code', t('رقم السيارة', 'Car number')], ['state', t('الحالة', 'Status')], ...(hasCost ? [['cost', t('الأعلى تكلفة', 'Highest cost')]] : []), ...(hasPO ? [['perOrder', t('الأعلى لكل طلب', 'Highest per order')]] : [])] as [Sort, string][])
      .map(([v, l]) => h('option', { value: v, selected: sort === v }, l))) as HTMLSelectElement;
  const toggle = can(app, 'map.view') ? h('div', { class: 'seg view-toggle', role: 'group', 'aria-label': t('طريقة العرض', 'View') }) : null;
  const drawToggle = () => toggle?.replaceChildren(...(['list', 'map'] as View[]).map((v) =>
    h('button', { type: 'button', 'aria-pressed': view === v ? 'true' : 'false', onclick: () => { view = v; setQuery(app, { view: v === 'map' ? 'map' : null }); drawToggle(); draw(); } },
      icon(v === 'list' ? 'List' : 'Map', { size: 16 }), v === 'list' ? t('قائمة', 'List') : t('خريطة', 'Map'))));

  const rank: Record<FleetState, number> = { stopped: 0, reserved: 1, working: 2, available: 3 };
  function rows() {
    const needle = q.trim().toLowerCase();
    return d.vehicles.filter((v) => (filter === 'all' || fleetState(v.opStatus, v.custody) === filter) &&
      (!needle || [v.code, v.plate, v.make, v.model, v.custody?.driver ?? '', v.custody?.driverCode ?? ''].join(' ').toLowerCase().includes(needle)))
      .sort((a, b) => sort === 'cost' ? (b.cost?.net ?? 0) - (a.cost?.net ?? 0)
        : sort === 'perOrder' ? (b.cost?.perOrder ?? -1) - (a.cost?.perOrder ?? -1)
        : sort === 'state' ? rank[fleetState(a.opStatus, a.custody)] - rank[fleetState(b.opStatus, b.custody)] || Number(a.code) - Number(b.code)
        : Number(a.code) - Number(b.code) || a.code.localeCompare(b.code));
  }
  let sel: number | null = null;
  const mark = () => stage.querySelectorAll<HTMLElement>('.vrow[data-id]').forEach((r) => r.classList.toggle('sel', Number(r.dataset.id) === sel));
  const unsel = () => { sel = null; mark(); setQuery(app, { car: null }); };
  const open = (v: V) => { sel = v.id; mark(); setQuery(app, { car: String(v.id) }); quick(app, v, unsel); };
  function draw() {
    const rs = rows();
    const n = rs.length === d.vehicles.length ? cars(d.vehicles.length) : t(`${num(rs.length)} من ${cars(d.vehicles.length)}`, `${num(rs.length)} of ${cars(d.vehicles.length)}`);
    // سبب واحد يخص كل السيارات يُقال مرة واحدة بدل تكراره في كل صف
    info.textContent = n + (hasCost && !hasPO && view === 'list' ? t(`. التكلفة لكل طلب غير متاحة في ${fmtPeriod(d)} لأن بيانات الطلبات ناقصة.`, `. Cost per order is not available for ${fmtPeriod(d)}: orders data is incomplete.`) : '');
    const clear = h('button', { type: 'button', class: 'btn sm', onclick: () => { q = ''; filter = 'all'; search.value = ''; setQuery(app, { q: null, status: null }); drawFilters(); draw(); search.focus(); } }, t('مسح البحث والفلتر', 'Clear search and filter'));
    sortEl.hidden = view === 'map';
    stage.replaceChildren(view === 'map' ? fleetMap(rs, open, clear) : list(app, rs, hasCost, hasPO, open, clear));
    mark();
  }
  const sortEl = h('label', { class: 'sort' }, h('span', {}, t('الترتيب', 'Sort by')), sortSel);
  drawFilters(); drawToggle(); draw();
  const pre = Number(qp.get('car'));
  const preV = pre ? d.vehicles.find((v) => v.id === pre) : null;
  if (preV) queueMicrotask(() => open(preV));

  return shell(app, '#/vehicles', { title: t('الأسطول', 'Fleet'), period: true, head: toggle },
    h('section', { class: 'panel-x lst', 'aria-label': t('السيارات', 'Vehicles') }, filters,
      h('div', { class: 'f-tools' }, h('label', { class: 'f-search' }, icon('Search', { size: 17 }), search), sortEl),
      info, stage));
}

function list(app: App, rs: V[], hasCost: boolean, hasPO: boolean, open: (v: V) => void, clear: HTMLElement) {
  if (!rs.length) return h('div', { class: 'empty' }, h('p', {}, t('لا سيارات تطابق البحث أو الفلتر.', 'No vehicles match this search or filter.')), clear);
  const odo = new Map((app.views ?? []).map((x) => [x.vehicle.id, x.odometer]));
  return h('div', { class: `vlist ${hasCost ? hasPO ? 'c-po' : 'c-net' : 'c-none'}`, role: 'list' },
    h('div', { class: 'vrow vhead', 'aria-hidden': 'true' },
      h('span', {}, t('السيارة', 'Vehicle')), h('span', {}, t('الحالة', 'Status')), h('span', {}, t('المندوب والعهدة', 'Driver and custody')), h('span', { class: 'v-odo' }, t('العداد وآخر تحديث', 'Odometer, last update')),
      hasCost ? h('span', { class: 'r' }, `${t('صافي الفترة', 'Period net')} (${cur()})`) : null, hasCost && hasPO ? h('span', { class: 'r' }, `${t('لكل طلب', 'Per order')} (${cur()})`) : null, h('span', {})),
    rs.map((v) => {
      const st = fleetState(v.opStatus, v.custody); const c = v.cost; const o = odo.get(v.id);
      return h('div', { class: `vrow st-${st}`, role: 'listitem', 'data-id': String(v.id) },
        h('button', { type: 'button', class: 'v-id', onclick: () => open(v), 'aria-label': t(`ملخص السيارة ${v.code}`, `Summary of vehicle ${v.code}`) },
          h('span', { class: 'v-num' }, v.code), h('span', { class: 'v-meta' }, h('b', {}, `${v.make} ${v.model}`), h('small', { dir: 'ltr' }, v.plate))),
        h('span', { class: 'v-state' }, h('i', { class: 'dot', 'aria-hidden': 'true' }), h('span', {}, stateLabel(st), v.opStatus !== 'ACTIVE' && v.opStatus !== 'STOPPED' ? h('small', {}, opLabel(v.opStatus)) : null)),
        h('span', { class: 'v-driver' }, v.custody ? [h('b', {}, v.custody.driver), ' ', h('small', {}, custodyLabel(v.custody.status))] : h('span', { class: 'muted' }, t('بلا مندوب', 'No driver'))),
        h('span', { class: 'v-odo' }, o ? [h('b', {}, `${num(o.value)} ${t('كم', 'km')}`), ' ', h('small', {}, day(o.at))] : h('span', { class: 'muted' }, t('لا قراءة', 'No reading'))),
        hasCost ? h('span', { class: 'v-cost r', dir: 'ltr' }, h('b', {}, c ? money(c.net) : '—'), h('small', { class: 'm-cur' }, cur())) : null,
        hasCost && hasPO ? h('span', { class: 'v-po r' }, c && c.perOrder !== null ? [h('small', { class: 'm-cur' }, t('لكل طلب', 'Per order')), h('b', { dir: 'ltr' }, money(c.perOrder)), h('small', {}, t(`${num(c.orders.matched)} طلب`, `${num(c.orders.matched)} orders`))] : h('small', {}, c ? ordersLabel(c.orders.status) : '—')) : null,
        h('span', { class: 'v-go', 'aria-hidden': 'true' }, icon('ChevronRight', { size: 16, cls: 'flip' })));
    }));
}

/* ---------- الخريطة: مخطط توضيحي بمواقع تجريبية (نفس معادلة الخادم demoPosition)، بلا خرائط خارجية ---------- */
export function demoPosition(id: number, now = new Date()) {
  const tt = Math.floor(now.getTime() / 600_000);
  const a = (id * 1.7 + tt * 0.05) % (2 * Math.PI);
  const r = 0.03 + ((id * 37) % 9) * 0.008;
  return { lat: 24.7136 + Math.sin(a) * r, lng: 46.6753 + Math.cos(a) * r * 1.2, at: new Date(tt * 600_000) };
}
function fleetMap(rs: V[], open: (v: V) => void, clear: HTMLElement) {
  const W = 1000, H = 560;
  const px = (lng: number) => 500 + ((lng - 46.6753) / 0.13) * 460;
  const py = (lat: number) => 280 - ((lat - 24.7136) / 0.105) * 250;
  const road = (d: string, w: number, minor = false) => svg('path', { d, fill: 'none', stroke: `var(--map-road${minor ? '-2' : ''})`, 'stroke-width': w });
  const base = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'map-base', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid slice' },
    ...[90, 170, 250].map((r, i) => svg('ellipse', { cx: 500, cy: 280, rx: r * 1.75, ry: r, fill: 'none', stroke: 'var(--map-road)', 'stroke-width': i === 1 ? 9 : 6 })),
    road('M40 300 C 300 270, 700 300, 960 250', 10), road('M470 20 C 500 200, 480 380, 530 540', 10), road('M120 60 L 880 500 M 160 520 L 840 80', 4, true));
  // المخطط توضيحي: إذا تقاربت سيارتان نباعد المؤشر عموديًا حتى يبقى كل رقم مقروءًا وقابلًا للضغط
  const placed: { x: number; y: number }[] = [];
  const place = (id: number) => {
    const g = demoPosition(id); const at = { x: Math.min(92, Math.max(8, (px(g.lng) / W) * 100)), y: Math.min(94, Math.max(10, (py(g.lat) / H) * 100)) };
    const hit = () => placed.some((o) => Math.abs(o.x - at.x) < 17 && Math.abs(o.y - at.y) < 9);
    for (let i = 0; i < 12 && hit(); i++) at.y = at.y + 9 > 94 ? 10 : at.y + 9;
    placed.push(at); return at;
  };
  const pins = rs.map((v) => {
    const at = place(v.id); const st = fleetState(v.opStatus, v.custody);
    return h('button', { type: 'button', class: `pin st-${st}`, style: `left:${at.x}%;top:${at.y}%`, onclick: () => open(v),
      'aria-label': t(`السيارة ${v.code}، ${detailLabel(v.opStatus, v.custody)}`, `Vehicle ${v.code}, ${detailLabel(v.opStatus, v.custody)}`) },
      h('i', { class: 'dot', 'aria-hidden': 'true' }), h('b', {}, v.code));
  });
  return h('figure', { class: 'fmap' },
    h('figcaption', {}, icon('Info', { size: 16 }), h('span', {}, h('b', {}, t('تتبّع تجريبي — ليس موقعًا حيًا', 'Demo tracking — not a live location')), t('. مخطط توضيحي، آخر تحديث ', '. Schematic only, updated '), dateTime(demoPosition(1).at.toISOString()), '.')),
    h('div', { class: 'map-canvas' }, base, pins, rs.length ? null : h('div', { class: 'map-empty' }, h('p', {}, t('لا سيارات تطابق الفلتر.', 'No vehicles match the filter.')), clear)));
}

/* ---------- الملخص الجانبي: نفس ترتيب ملف السيارة مختصرًا، ومنه الملف الكامل ---------- */
function quick(app: App, v: V, onClose: () => void) {
  const full = app.views?.find((x) => x.vehicle.id === v.id) ?? null;
  const c = v.cost;
  const openIssues = (full?.issues ?? []).filter((i) => i.stage.kind === 'OPEN' || i.stage.kind === 'WORKING').length;
  const href = `#/vehicles/${v.id}`;
  const row = (label: string, value: Child, tab?: string) => h('div', {}, h('dt', {}, label), h('dd', {}, h('span', {}, value), tab ? h('a', { class: 'link', href: `${href}?tab=${tab}`, 'aria-label': t(`تفاصيل ${label}`, `${label} details`) }, t('تفاصيل', 'Details')) : null));
  const body = h('div', { class: `quick ${v.opStatus === 'ACTIVE' ? 'st-working' : 'st-stopped'}` },
    h('header', { class: 'q-head' }, h('h2', { class: 'q-num' }, t(`السيارة ${v.code}`, `Vehicle ${v.code}`)),
      h('p', {}, h('bdi', {}, `${v.make} ${v.model}`), ' · ', h('bdi', {}, v.plate))),
    h('dl', { class: 'fields' },
      row(t('الحالة التشغيلية', 'Operational status'), [h('i', { class: 'dot', 'aria-hidden': 'true' }), ' ', opLabel(v.opStatus)]),
      row(t('المندوب', 'Driver'), v.custody ? [h('b', {}, v.custody.driver), h('small', {}, custodyLabel(v.custody.status))] : t('بلا مندوب', 'No driver'), 'custody'),
      full?.odometer ? row(t('العداد', 'Odometer'), [`${num(full.odometer.value)} ${t('كم', 'km')}`, h('small', {}, day(full.odometer.at))]) : null,
      full?.contract ? row(t('نهاية العقد', 'Contract ends'), day(full.contract.endDate), 'contract') : null,
      full?.issues ? row(t('بلاغات مفتوحة', 'Open issues'), openIssues ? h('b', {}, num(openIssues)) : t('لا يوجد', 'None'), full.issues.length ? 'issues' : undefined) : null),
    c ? h('section', { class: 'q-cost', 'aria-label': t('ملخص التكلفة', 'Cost summary') },
      h('p', { class: 'q-per' }, t('صافي التكلفة المعتمدة', 'Approved net cost'), ' · ', fmtPeriod(app.period ?? { from: '', to: '' })),
      h('b', { class: 'q-net' }, h('bdi', { dir: 'ltr' }, money(c.net)), h('small', {}, cur())),
      stack(parts(c)),
      h('p', { class: 'q-eq' }, c.perOrder !== null ? [t('لكل طلب: ', 'Per order: '), h('b', {}, `${money(c.perOrder)} ${cur()}`), t(` على ${num(c.orders.matched)} طلب`, ` over ${num(c.orders.matched)} orders`), c.orders.through ? t(` حتى ${day(c.orders.through)}`, ` to ${day(c.orders.through)}`) : null] : [t('التكلفة لكل طلب غير متاحة: ', 'Cost per order not available: '), ordersLabel(c.orders.status)]),
      h('a', { class: 'link', href: `${href}?tab=expenses` }, t('ملخص المصاريف', 'Expense summary'))) : null,
    h('a', { class: 'btn primary block q-open', href }, t('فتح الملف الكامل', 'Open full profile')));
  drawer(t(`ملخص السيارة ${v.code}`, `Vehicle ${v.code} summary`), body, onClose);
}
