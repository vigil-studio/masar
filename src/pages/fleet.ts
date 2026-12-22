import type { Dashboard } from '../api.js';
import { h, icon, svg } from '../dom.js';
import { cars, cur, dateTime, day, money, num, t } from '../i18n.js';
import { detailLabel, fleetState, ordersLabel, stateLabel, type FleetState } from '../labels.js';
import { can, drawer, initials, shell, type App } from '../shell.js';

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

/* ---------- الأسطول: بحث + فلاتر + فرز، والتبديل بين قائمة وخريطة ---------- */
export function fleetPage(app: App, d: Dashboard) {
  const qp = app.query;
  let q = qp.get('q') ?? '';
  let filter = (STATES as string[]).includes(qp.get('status') ?? '') ? (qp.get('status') as FleetState) : 'all';
  const hasCost = !!d.totals;
  let sort: Sort = (['code', 'cost', 'perOrder', 'state'] as Sort[]).includes(qp.get('sort') as Sort) ? (qp.get('sort') as Sort) : 'code';
  if (!hasCost && (sort === 'cost' || sort === 'perOrder')) sort = 'code';
  let view: View = qp.get('view') === 'map' && can(app, 'map.view') ? 'map' : 'list';
  const count = (s: FleetState) => d.vehicles.filter((v) => fleetState(v.opStatus, v.custody) === s).length;

  const stage = h('div', { class: 'f-stage' });
  const info = h('p', { class: 'f-info', 'aria-live': 'polite' });
  const search = h('input', { type: 'search', value: q, placeholder: t('رقم، لوحة، موديل أو مندوب', 'Number, plate, model or driver'), 'aria-label': t('بحث في السيارات', 'Search vehicles'),
    oninput: (e: Event) => { q = (e.target as HTMLInputElement).value; setQuery(app, { q: q.trim() || null }); draw(); } }) as HTMLInputElement;
  const filters = h('div', { class: 'filters', role: 'group', 'aria-label': t('تصفية حسب الحالة', 'Filter by status') });
  const drawFilters = () => filters.replaceChildren(...(['all', ...STATES] as const).map((s) =>
    h('button', { type: 'button', class: `flt ${s !== 'all' ? 'st-' + s : ''}`, 'aria-pressed': filter === s ? 'true' : 'false',
      onclick: () => { filter = s; setQuery(app, { status: s }); drawFilters(); draw(); } },
      s !== 'all' ? h('i', { class: 'dot', 'aria-hidden': 'true' }) : null, s === 'all' ? t('الكل', 'All') : stateLabel(s), h('b', {}, num(s === 'all' ? d.vehicles.length : count(s))))));
  const sortSel = h('select', { 'aria-label': t('ترتيب', 'Sort'), onchange: (e: Event) => { sort = (e.target as HTMLSelectElement).value as Sort; setQuery(app, { sort: sort === 'code' ? null : sort }); draw(); } },
    ...([['code', t('رقم السيارة', 'Car number')], ['state', t('الحالة', 'Status')], ...(hasCost ? [['cost', t('الأعلى تكلفة', 'Highest cost')], ['perOrder', t('الأعلى لكل طلب', 'Highest per order')]] : [])] as [Sort, string][])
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
    info.textContent = rs.length === d.vehicles.length ? cars(d.vehicles.length) : t(`${num(rs.length)} من ${cars(d.vehicles.length)}`, `${num(rs.length)} of ${cars(d.vehicles.length)}`);
    const clear = h('button', { type: 'button', class: 'btn ghost sm', onclick: () => { q = ''; filter = 'all'; search.value = ''; setQuery(app, { q: null, status: null }); drawFilters(); draw(); } }, t('مسح الفلاتر', 'Clear filters'));
    stage.replaceChildren(view === 'map' ? fleetMap(rs, open, clear) : list(rs, hasCost, open, clear));
    mark();
    stage.classList.remove('swap'); void stage.offsetWidth; stage.classList.add('swap');
  }
  drawFilters(); drawToggle(); draw();
  const pre = Number(qp.get('car'));
  const preV = pre ? d.vehicles.find((v) => v.id === pre) : null;
  if (preV) queueMicrotask(() => open(preV));

  return shell(app, '#/vehicles', { title: t('الأسطول', 'Fleet'), period: true, head: toggle },
    h('div', { class: 'f-tools' }, h('label', { class: 'f-search' }, icon('Search'), search), filters, h('label', { class: 'sort' }, icon('ArrowUpDown', { size: 16 }), sortSel)),
    info, stage);
}

function list(rs: V[], hasCost: boolean, open: (v: V) => void, clear: HTMLElement) {
  if (!rs.length) return h('div', { class: 'empty' }, icon('Search'), h('p', {}, t('لا سيارات تطابق البحث أو الفلتر.', 'No vehicles match this search or filter.')), clear);
  return h('div', { class: `vlist ${hasCost ? '' : 'no-cost'}`, role: 'list' },
    h('div', { class: 'vrow vhead', 'aria-hidden': 'true' },
      h('span', {}, t('السيارة', 'Vehicle')), h('span', {}, t('الحالة', 'Status')), h('span', {}, t('المندوب', 'Driver')),
      hasCost ? h('span', { class: 'r' }, t('صافي الفترة', 'Period net')) : null, hasCost ? h('span', { class: 'r' }, t('لكل طلب', 'Per order')) : null, h('span', {})),
    rs.map((v) => {
      const st = fleetState(v.opStatus, v.custody); const c = v.cost;
      return h('div', { class: `vrow st-${st}`, role: 'listitem', 'data-id': String(v.id) },
        h('button', { type: 'button', class: 'v-id', onclick: () => open(v), 'aria-label': t(`ملخص السيارة ${v.code}`, `Summary of vehicle ${v.code}`) },
          h('span', { class: `v-num plate md st-${st}`, dir: 'ltr' }, v.code), h('span', { class: 'v-meta' }, h('b', {}, `${v.make} ${v.model}`), h('small', { dir: 'ltr' }, v.plate))),
        h('span', { class: 'v-state' }, h('i', { class: 'dot', 'aria-hidden': 'true' }), detailLabel(v.opStatus, v.custody)),
        h('span', { class: 'v-driver' }, v.custody ? [h('span', { class: 'avatar sm', 'aria-hidden': 'true' }, initials(v.custody.driver)), h('span', {}, h('b', {}, v.custody.driver), h('small', { dir: 'ltr' }, v.custody.driverCode ?? ''))] : h('span', { class: 'none' }, '—')),
        hasCost ? h('span', { class: 'v-cost r' }, c ? [h('b', {}, money(c.net)), h('small', {}, cur())] : '—') : null,
        hasCost ? h('span', { class: 'v-po r' }, c && c.perOrder !== null ? [h('b', {}, money(c.perOrder)), h('small', {}, t(`${num(c.orders.matched)} طلب`, `${num(c.orders.matched)} orders`))] : h('small', { class: 'reason' }, c ? ordersLabel(c.orders.status) : '—')) : null,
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
  const base = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'map-base', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid slice' },
    ...[90, 170, 250].map((r, i) => svg('ellipse', { cx: 500, cy: 280, rx: r * 1.75, ry: r, fill: 'none', stroke: 'var(--map-road)', 'stroke-width': i === 1 ? 9 : 6 })),
    svg('path', { d: 'M40 300 C 300 270, 700 300, 960 250', fill: 'none', stroke: 'var(--map-road)', 'stroke-width': 10 }),
    svg('path', { d: 'M470 20 C 500 200, 480 380, 530 540', fill: 'none', stroke: 'var(--map-road)', 'stroke-width': 10 }),
    svg('path', { d: 'M120 60 L 880 500 M 160 520 L 840 80', fill: 'none', stroke: 'var(--map-road-2)', 'stroke-width': 4 }),
    svg('circle', { cx: 500, cy: 280, r: 5, fill: 'var(--ink)' }));
  const pins = rs.map((v) => {
    const p = demoPosition(v.id); const st = fleetState(v.opStatus, v.custody);
    return h('button', { type: 'button', class: `pin st-${st}`, style: `left:${(px(p.lng) / W) * 100}%;top:${(py(p.lat) / H) * 100}%`, onclick: () => open(v),
      'aria-label': t(`السيارة ${v.code}، ${detailLabel(v.opStatus, v.custody)}`, `Vehicle ${v.code}, ${detailLabel(v.opStatus, v.custody)}`) },
      h('i', { class: 'dot', 'aria-hidden': 'true' }), h('b', {}, v.code));
  });
  return h('figure', { class: 'fmap' },
    h('div', { class: 'map-canvas' }, base, pins),
    h('figcaption', {}, h('b', {}, t('تتبّع تجريبي — ليس موقعًا حيًا', 'Demo tracking — not a live location')), ' · ', t('مخطط توضيحي', 'Schematic'), ' · ',
      t('آخر تحديث ', 'Updated '), dateTime(demoPosition(1).at.toISOString())),
    rs.length ? null : h('div', { class: 'map-empty' }, h('p', {}, t('لا سيارات تطابق الفلتر.', 'No vehicles match the filter.')), clear));
}

/* ---------- الملخص السريع: يفتح من القائمة أو الخريطة، ومنه الملف الكامل ---------- */
function quick(app: App, v: V, onClose: () => void) {
  const st = fleetState(v.opStatus, v.custody);
  const full = app.views?.find((x) => x.vehicle.id === v.id) ?? null;
  const c = v.cost;
  const openIssues = (full?.issues ?? []).filter((i) => i.stage.kind === 'OPEN' || i.stage.kind === 'WORKING').length;
  const href = `#/vehicles/${v.id}`;
  const body = h('div', { class: `quick st-${st}` },
    h('div', { class: 'q-id' }, h('span', { class: `q-num plate xl st-${st}` }, h('b', { dir: 'ltr' }, v.code)),
      h('div', {}, h('b', { class: 'q-model' }, `${v.make} ${v.model}`), h('small', { dir: 'ltr' }, v.plate),
        h('span', { class: `pill st-${st}` }, h('i', { class: 'dot', 'aria-hidden': 'true' }), detailLabel(v.opStatus, v.custody)))),
    h('div', { class: 'q-driver' }, v.custody ? [h('span', { class: 'avatar', 'aria-hidden': 'true' }, initials(v.custody.driver)), h('div', {}, h('small', {}, t('المندوب', 'Driver')), h('b', {}, v.custody.driver), h('small', { dir: 'ltr' }, v.custody.driverCode ?? ''))]
      : h('span', { class: 'none' }, t('بلا مندوب الآن', 'No driver now'))),
    c ? h('div', { class: 'q-cost' },
      c.perOrder !== null ? [h('span', { class: 'q-k' }, t('تكلفة الطلب', 'Cost per order')), h('b', { class: 'q-po' }, money(c.perOrder), h('small', {}, cur())),
          h('span', { class: 'q-eq', dir: 'auto' }, h('bdi', {}, money(c.net)), ` ${cur()} ÷ `, h('bdi', {}, num(c.orders.matched)), t(' طلب', ' orders'))]
        : [h('span', { class: 'q-k' }, t('صافي التكلفة', 'Net cost')), h('b', { class: 'q-po' }, money(c.net), h('small', {}, cur())), h('span', { class: 'q-eq' }, icon('Info', { size: 14 }), ordersLabel(c.orders.status))]) : null,
    h('dl', { class: 'q-facts' },
      full?.odometer ? h('div', {}, h('dt', {}, t('العداد', 'Odometer')), h('dd', {}, `${num(full.odometer.value)} ${t('كم', 'km')}`)) : null,
      full?.contract ? h('div', {}, h('dt', {}, t('نهاية العقد', 'Contract ends')), h('dd', {}, day(full.contract.endDate))) : null,
      full?.issues ? h('div', {}, h('dt', {}, t('بلاغات مفتوحة', 'Open issues')), h('dd', { class: openIssues ? 'hot' : '' }, num(openIssues))) : null),
    h('nav', { class: 'q-links', 'aria-label': t('أقسام الملف', 'Profile sections') },
      full?.contract !== undefined ? h('a', { href: `${href}?tab=contract` }, icon('FileText', { size: 16 }), t('العقد', 'Contract')) : null,
      h('a', { href: `${href}?tab=custody` }, icon('KeyRound', { size: 16 }), t('العهد', 'Custody')),
      full?.issues ? h('a', { href: `${href}?tab=issues` }, icon('Wrench', { size: 16 }), t('البلاغات', 'Issues')) : null,
      c ? h('a', { href: `${href}?tab=expenses` }, icon('Receipt', { size: 16 }), t('المصاريف', 'Expenses')) : null),
    h('a', { class: 'btn dark block q-open', href }, t('فتح الملف الكامل', 'Open full profile'), icon('ArrowRight', { size: 16, cls: 'flip' })));
  drawer(t(`ملخص السيارة ${v.code}`, `Vehicle ${v.code} summary`), body, onClose);
}
