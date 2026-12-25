import type { Dashboard, VehicleView } from '../api.js';
import { h, icon } from '../dom.js';
import { cur, day, daysLeft as leftText, money, num, period as fmtPeriod, sep, t, tl } from '../i18n.js';
import { basisLabel, ordersLabel } from '../labels.js';
import { can, replaceUrl, shell, type App } from '../shell.js';
import { empty, signed } from './common.js';
import { issueRows } from './vehicle.js';

const groupHead = (label: string, n: number, cls = '') => h('h2', { class: `lst-g ${cls}` }, label, ' ', h('span', {}, num(n)));

/* ---------- العقود: السؤال هو «ما الذي ينتهي قريبًا؟»، فالمدة هي العمود الأوضح ---------- */
export function contractsPage(app: App) {
  const map = new Map<string, { k: NonNullable<VehicleView['contract']>; cars: VehicleView['vehicle'][] }>();
  for (const v of app.views ?? []) if (v.contract) {
    const e = map.get(v.contract.number) ?? { k: v.contract, cars: [] };
    e.cars.push(v.vehicle); map.set(v.contract.number, e);
  }
  const today = app.today;
  const daysLeft = (end: string) => Math.round((Date.parse(end) - Date.parse(today)) / 86_400_000);
  const list = [...map.values()].sort((a, b) => a.k.endDate.localeCompare(b.k.endDate));
  // المنتهي مجموعة وحده: لا يُعدّ مع ما سينتهي
  const ended = list.filter(({ k }) => daysLeft(k.endDate) < 0);
  const soon = list.filter(({ k }) => daysLeft(k.endDate) >= 0 && daysLeft(k.endDate) <= 30);
  const later = list.filter(({ k }) => daysLeft(k.endDate) > 30);
  const row = ({ k, cars }: (typeof list)[number]) => {
    const left = daysLeft(k.endDate);
    const span = Math.max(Date.parse(k.endDate) - Date.parse(k.startDate), 1);
    const done = Math.min(100, Math.max(0, ((Date.parse(today) - Date.parse(k.startDate)) / span) * 100));
    return h('div', { class: `row ct ${left >= 0 && left <= 30 ? 'soon' : ''}` },
      h('div', { class: 'ct-main' }, h('b', {}, h('bdi', {}, k.number)), h('small', {}, k.office)),
      h('div', { class: 'ct-term' },
        h('b', {}, left < 0 ? t('منتهٍ', 'Ended') : left === 0 ? t('ينتهي اليوم', 'Ends today') : leftText(left)),
        h('span', { class: 'term', role: 'img', 'aria-label': t(`مضى ${Math.round(done)}٪ من مدة العقد`, `${Math.round(done)}% of the term elapsed`) }, h('i', { style: `inline-size:${done}%` })),
        h('small', {}, t(`من ${day(k.startDate)} إلى ${day(k.endDate)}`, `${day(k.startDate)} to ${day(k.endDate)}`))),
      h('div', { class: 'ct-rent' }, h('b', {}, k.rentAmount == null ? '—' : [h('bdi', { dir: 'ltr' }, money(k.rentAmount)), ' ', cur()]), h('small', {}, t(`للسيارة ${basisLabel(k.pricingBasis)}`, `per vehicle ${basisLabel(k.pricingBasis)}`))),
      h('div', { class: 'ct-cars' }, cars.map((c) => h('a', { class: 'num-link', href: `#/vehicles/${c.id}?tab=contract`, 'aria-label': t(`عقد السيارة ${c.code}`, `Contract of vehicle ${c.code}`) }, c.code))));
  };
  return shell(app, '#/contracts', { title: t('العقود', 'Contracts'), period: true },
    list.length ? h('section', { class: 'panel-x lst', 'aria-label': t('العقود', 'Contracts') },
      h('div', { class: 'row rhead ct', 'aria-hidden': 'true' }, h('span', {}, t('العقد والمكتب', 'Contract and office')), h('span', {}, t('المدة المتبقية', 'Time left')), h('span', {}, t('الإيجار', 'Rent')), h('span', {}, t('السيارات', 'Vehicles'))),
      soon.length ? [groupHead(t('تنتهي خلال 30 يومًا', 'Ending within 30 days'), soon.length), soon.map(row)] : null,
      later.length ? [groupHead(t('سارية', 'Running'), later.length), later.map(row)] : null,
      ended.length ? [groupHead(t('منتهية', 'Ended'), ended.length), ended.map(row)] : null)
      : empty(t('لا عقود في هذه الفترة.', 'No contracts in this period.'), 'FileText'));
}

/* ---------- البلاغات: قائمة عمل واحدة مجمّعة بالمرحلة. المرحلة عنوان المجموعة فلا تتكرر في الصف ---------- */
export function issuesPage(app: App) {
  // دور يدير البلاغات ولا يملك عرضها: الخادم لا يرسلها، فلا نقول «لا بلاغات»
  if (!can(app, 'issues.view')) return shell(app, '#/issues', { title: t('البلاغات', 'Issues') }, h('section', { class: 'panel-x' },
    empty(t('دورك لا يملك صلاحية عرض البلاغات. اطلبها من مالك الحساب.', 'Your role cannot view issues. Ask the account owner for access.'), 'Lock')));
  type F = 'open' | 'closed' | 'all';
  const all = (app.views ?? []).flatMap((v) => (v.issues ?? []).map((i) => ({ ...i, car: v.vehicle })))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const isOpen = (k: string) => k === 'OPEN' || k === 'WORKING';
  let f: F = (['open', 'closed', 'all'] as F[]).includes(app.query.get('f') as F) ? (app.query.get('f') as F) : 'open';
  const box = h('div', {});
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': t('تصفية', 'Filter') });
  const draw = () => {
    const n = { open: all.filter((i) => isOpen(i.stage.kind)).length, closed: all.filter((i) => !isOpen(i.stage.kind)).length, all: all.length };
    seg.replaceChildren(...(['open', 'closed', 'all'] as F[]).map((k) => h('button', { type: 'button', 'aria-pressed': f === k ? 'true' : 'false',
      onclick: () => { f = k; replaceUrl('#/issues', k === 'open' ? '#/issues' : `#/issues?f=${k}`); draw(); } },
      k === 'open' ? t('مفتوحة', 'Open') : k === 'closed' ? t('مغلقة', 'Closed') : t('الكل', 'All'), h('b', {}, num(n[k])))));
    const rows = all.filter((i) => f === 'all' || (f === 'open') === isOpen(i.stage.kind));
    const kr = (k: string) => ({ OPEN: 0, WORKING: 1, CLOSED: 2, CANCELLED: 3 } as Record<string, number>)[k] ?? 4;
    const stages: string[] = [];
    for (const i of [...rows].sort((a, b) => kr(a.stage.kind) - kr(b.stage.kind))) if (!stages.includes(tl(i.stage))) stages.push(tl(i.stage));
    box.replaceChildren(rows.length ? h('section', { class: 'panel-x lst', 'aria-label': t('البلاغات', 'Issues') }, stages.map((name) => {
      const g = rows.filter((i) => tl(i.stage) === name);
      return h('div', { class: `iss-group k-${g[0].stage.kind.toLowerCase()}` },
        h('h2', { class: 'lst-g' }, h('i', { class: 'dot', 'aria-hidden': 'true' }), name, ' ', h('span', {}, num(g.length))),
        issueRows(g, (i) => (i as typeof all[number]).car));
    })) : h('section', { class: 'panel-x' }, empty(f === 'open' ? t('لا بلاغات مفتوحة.', 'No open issues.') : t('لا بلاغات.', 'No issues.'))));
  };
  draw();
  return shell(app, '#/issues', { title: t('البلاغات', 'Issues'), head: seg }, box);
}

/* ---------- التقارير: كم كلّف الطلب الواحد في كل سيارة؟ ما لا يمكن حسابه يُفصل ويُذكر سببه مرة واحدة ---------- */
export function reportsPage(app: App, d: Dashboard) {
  const rows = d.vehicles.filter((v) => v.cost);
  const ok = rows.filter((v) => v.cost!.perOrder !== null).sort((a, b) => b.cost!.perOrder! - a.cost!.perOrder!);
  const no = rows.filter((v) => v.cost!.perOrder === null).sort((a, b) => b.cost!.net - a.cost!.net);
  const orders = ok.reduce((s, v) => s + v.cost!.orders.matched, 0);
  const net = ok.reduce((s, v) => s + v.cost!.orders.net, 0);
  const through = ok.map((v) => v.cost!.orders.through).find(Boolean);
  const max = Math.max(1, ...ok.map((v) => v.cost!.perOrder!));
  const reasons = [...new Set(no.map((v) => ordersLabel(v.cost!.orders.status)))];
  const item = (v: (typeof rows)[number]) => {
    const c = v.cost!;
    return h('li', {}, h('a', { class: 'row rp', href: `#/vehicles/${v.id}` },
      h('span', { class: 'rp-car' }, h('b', {}, t(`السيارة ${v.code}`, `Vehicle ${v.code}`)), h('small', {}, h('bdi', {}, `${v.make} ${v.model}`))),
      h('span', { class: 'rp-bar', 'aria-hidden': 'true' }, c.perOrder !== null ? h('i', { style: `inline-size:${(c.perOrder / max) * 100}%` }) : null),
      h('b', { class: 'r rp-po', dir: 'ltr' }, c.perOrder !== null ? money(c.perOrder) : '—'),
      h('span', { class: 'r rp-net', dir: 'ltr', 'data-k': t('الصافي', 'Net') }, money(c.net)),
      h('span', { class: 'r rp-ord', 'data-k': t('الطلبات', 'Orders') }, num(c.orders.matched))));
  };
  return shell(app, '#/reports', { title: t('التكلفة لكل طلب', 'Cost per order'), period: true },
    rows.length ? h('section', { class: 'panel-x lst rank', 'aria-label': t('تقرير التكلفة لكل طلب', 'Cost per order report') },
      h('div', { class: 'fin rp-sum' },
        h('div', {}, h('span', {}, t('متوسط التكلفة لكل طلب', 'Average cost per order'), through ? t(` حتى ${day(through)}`, ` to ${day(through)}`) : null), ok.length ? h('b', {}, h('bdi', { dir: 'ltr' }, money(Math.round(net / Math.max(orders, 1)))), h('small', {}, cur())) : h('em', {}, t('غير متاح', 'Not available'))),
        h('div', {}, h('span', {}, t('سيارات محسوبة', 'Vehicles calculated')), h('b', {}, t(`${num(ok.length)} من ${num(rows.length)}`, `${num(ok.length)} of ${num(rows.length)}`))),
        d.totals ? h('div', {}, h('span', {}, t('صافي تكلفة الأسطول', 'Fleet net cost'), d.totals.archivedNet ? [t('، منه ', ', '), h('bdi', { dir: 'ltr' }, signed(d.totals.archivedNet)), t(' لسيارات مؤرشفة', ' of it for archived vehicles')] : null), h('b', {}, h('bdi', { dir: 'ltr' }, money(d.totals.net)), h('small', {}, cur()))) : null),
      h('div', { class: 'row rhead rp', 'aria-hidden': 'true' }, h('span', {}, t('السيارة', 'Vehicle')), h('span', {}), h('span', { class: 'r' }, `${t('لكل طلب', 'Per order')} (${cur()})`), h('span', { class: 'r' }, `${t('الصافي', 'Net')} (${cur()})`), h('span', { class: 'r' }, t('الطلبات المطابقة', 'Matched orders'))),
      ok.length ? h('ol', {}, ok.map(item)) : null,
      no.length ? [h('div', { class: 'rp-why' }, icon('Info', { size: 16 }), h('p', {}, h('b', {}, t(`${num(no.length)} غير محسوبة في ${fmtPeriod(d)}: `, `${num(no.length)} not calculated in ${fmtPeriod(d)}: `)), reasons.join(sep()), t('. السبب التفصيلي داخل ملف كل سيارة.', '. The exact reason is in each vehicle profile.'))), h('ol', { class: 'na' }, no.map(item))] : null)
      : empty(t('لا تكاليف في هذه الفترة.', 'No costs in this period.'), 'ChartColumn'));
}
