import type { Dashboard, VehicleView } from '../api.js';
import { h } from '../dom.js';
import { cur, day, money, num, t, tl } from '../i18n.js';
import { basisLabel, ordersLabel } from '../labels.js';
import { shell, type App } from '../shell.js';
import { empty } from './common.js';
import { issueRows } from './vehicle.js';

const vlink = (id: number, code: string, tab?: string) => h('a', { class: 'v-chip plate sm', href: `#/vehicles/${id}${tab ? '?tab=' + tab : ''}`, 'aria-label': t(`السيارة ${code}`, `Vehicle ${code}`) }, h('b', { dir: 'ltr' }, code));

/* ---------- العقود: عقد واحد لكل سطر، مع سياراته ونهايته ---------- */
export function contractsPage(app: App) {
  const map = new Map<string, { k: NonNullable<VehicleView['contract']>; cars: VehicleView['vehicle'][] }>();
  for (const v of app.views ?? []) if (v.contract) {
    const e = map.get(v.contract.number) ?? { k: v.contract, cars: [] };
    e.cars.push(v.vehicle); map.set(v.contract.number, e);
  }
  const today = new Date().toISOString().slice(0, 10);
  const daysLeft = (end: string) => Math.round((Date.parse(end) - Date.parse(today)) / 86_400_000);
  const list = [...map.values()].sort((a, b) => a.k.endDate.localeCompare(b.k.endDate));
  const soon = list.filter(({ k }) => daysLeft(k.endDate) <= 30);
  const later = list.filter(({ k }) => daysLeft(k.endDate) > 30);
  const row = ({ k, cars }: (typeof list)[number]) => {
    const left = daysLeft(k.endDate);
    const span = Math.max(Date.parse(k.endDate) - Date.parse(k.startDate), 1);
    const done = Math.min(100, Math.max(0, ((Date.parse(today) - Date.parse(k.startDate)) / span) * 100));
    return h('div', { class: `row ct ${left <= 30 ? 'soon' : ''}` },
      h('div', { class: 'r-main' }, h('b', { dir: 'ltr' }, k.number), h('small', {}, k.office)),
      h('div', { class: 'r-cars' }, cars.map((c) => vlink(c.id, c.code, 'contract'))),
      h('div', { class: 'r-rent' }, h('b', {}, money(k.rentAmount)), h('small', {}, `${cur()} ${basisLabel(k.pricingBasis)}`)),
      h('div', { class: 'r-term' },
        h('div', { class: 'term-l' }, h('span', {}, day(k.startDate)), h('b', {}, day(k.endDate))),
        h('span', { class: 'term', role: 'img', 'aria-label': t(`مضى ${Math.round(done)}٪ من مدة العقد`, `${Math.round(done)}% of the term elapsed`) }, h('i', { style: `inline-size:${done}%` })),
        h('small', { class: 'r-left' }, left < 0 ? t('منتهٍ', 'Ended') : left === 0 ? t('ينتهي اليوم', 'Ends today') : t(`باقي ${num(left)} يوم`, `${num(left)} days left`))));
  };
  const head = h('div', { class: 'row rhead ct', 'aria-hidden': 'true' }, h('span', {}, t('العقد', 'Contract')), h('span', {}, t('السيارات', 'Vehicles')), h('span', {}, t('الإيجار', 'Rent')), h('span', {}, t('المدة', 'Term')));
  return shell(app, '#/contracts', { title: t('العقود', 'Contracts'), sub: list.length ? t(`${num(list.length)} عقود · الأقرب انتهاءً أولًا`, `${num(list.length)} contracts · ending soonest first`) : undefined, period: true },
    list.length ? h('div', { class: 'rows ct-rows' },
      soon.length ? [h('h2', { class: 'grp' }, t('تنتهي خلال 30 يومًا', 'Ending within 30 days'), h('span', { class: 'n' }, num(soon.length))), head, soon.map(row)] : null,
      later.length ? [h('h2', { class: 'grp' }, t('سارية', 'Running'), h('span', { class: 'n' }, num(later.length))), soon.length ? null : head, later.map(row)] : null)
      : empty(t('لا عقود في هذه الفترة.', 'No contracts in this period.'), 'FileText'));
}

/* ---------- البلاغات: المفتوحة أولًا، مع رابط السيارة ---------- */
export function issuesPage(app: App) {
  type F = 'open' | 'closed' | 'all';
  const all = (app.views ?? []).flatMap((v) => (v.issues ?? []).map((i) => ({ ...i, car: v.vehicle })))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const isOpen = (k: string) => k === 'OPEN' || k === 'WORKING';
  let f: F = (['open', 'closed', 'all'] as F[]).includes(app.query.get('f') as F) ? (app.query.get('f') as F) : 'open';
  const box = h('div', { class: 'f-stage' });
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': t('تصفية', 'Filter') });
  const draw = () => {
    const n = { open: all.filter((i) => isOpen(i.stage.kind)).length, closed: all.filter((i) => !isOpen(i.stage.kind)).length, all: all.length };
    seg.replaceChildren(...(['open', 'closed', 'all'] as F[]).map((k) => h('button', { type: 'button', 'aria-pressed': f === k ? 'true' : 'false',
      onclick: () => { f = k; history.replaceState(null, '', k === 'open' ? '#/issues' : `#/issues?f=${k}`); draw(); } },
      k === 'open' ? t('مفتوحة', 'Open') : k === 'closed' ? t('مغلقة', 'Closed') : t('الكل', 'All'), h('b', {}, num(n[k])))));
    const rows = all.filter((i) => f === 'all' || (f === 'open') === isOpen(i.stage.kind));
    const stages: string[] = [];
    const kr = (k: string) => ({ OPEN: 0, WORKING: 1, CLOSED: 2, CANCELLED: 3 } as Record<string, number>)[k] ?? 4;
    for (const i of [...rows].sort((a, b) => kr(a.stage.kind) - kr(b.stage.kind))) if (!stages.includes(tl(i.stage))) stages.push(tl(i.stage));
    const car = (i: NonNullable<VehicleView['issues']>[number]) => vlink((i as typeof all[number]).car.id, (i as typeof all[number]).car.code, 'issues');
    box.replaceChildren(rows.length ? h('div', { class: 'iss-groups' }, stages.map((sname) => {
      const g = rows.filter((i) => tl(i.stage) === sname);
      return h('section', { class: `iss-group k-${g[0].stage.kind.toLowerCase()}`, 'aria-label': sname },
        h('h2', { class: 'grp' }, h('i', { class: 'dot', 'aria-hidden': 'true' }), sname, h('span', { class: 'n' }, num(g.length))),
        issueRows(g, car));
    }))
      : empty(f === 'open' ? t('لا بلاغات مفتوحة.', 'No open issues.') : t('لا بلاغات.', 'No issues.')));
    box.classList.remove('swap'); void box.offsetWidth; box.classList.add('swap');
  };
  draw();
  return shell(app, '#/issues', { title: t('البلاغات', 'Issues'), head: seg }, box);
}

/* ---------- التقارير: تكلفة كل سيارة في الفترة، وتكلفة الطلب حين تكتمل بيانات الطلبات ---------- */
export function reportsPage(app: App, d: Dashboard) {
  const rows = d.vehicles.filter((v) => v.cost).sort((a, b) => (b.cost!.perOrder ?? -1) - (a.cost!.perOrder ?? -1) || b.cost!.net - a.cost!.net);
  const max = Math.max(...rows.map((v) => v.cost!.net), 1);
  const withPO = rows.filter((v) => v.cost!.perOrder !== null);
  const orders = withPO.reduce((s, v) => s + v.cost!.orders.matched, 0);
  const net = withPO.reduce((s, v) => s + v.cost!.net, 0);
  return shell(app, '#/reports', { title: t('التكلفة لكل سيارة', 'Cost by vehicle'), period: true },
    h('div', { class: 'r-sum' },
      d.totals ? h('div', {}, h('span', {}, t('صافي الفترة', 'Net for the period')), h('b', {}, money(d.totals.net), h('small', {}, ` ${cur()}`))) : null,
      h('div', {}, h('span', {}, t('متوسط تكلفة الطلب', 'Average cost per order')), withPO.length ? h('b', {}, money(Math.round(net / Math.max(orders, 1))), h('small', {}, ` ${cur()}`)) : h('b', { class: 'na' }, '—')),
      h('div', {}, h('span', {}, t('سيارات بتكلفة طلب مكتملة', 'Vehicles with complete cost per order')), h('b', {}, `${num(withPO.length)}/${num(rows.length)}`))),
    rows.length ? h('div', { class: 'rank' },
      h('div', { class: 'rk-head', 'aria-hidden': 'true' }, h('span', {}, t('السيارة', 'Vehicle')), h('span', {}, t('صافي التكلفة', 'Net cost')), h('span', { class: 'r' }, t('الطلبات', 'Orders')), h('span', { class: 'r' }, t('لكل طلب', 'Per order'))),
      h('ol', {}, rows.map((v) => {
        const c = v.cost!;
        return h('li', {}, h('a', { href: `#/vehicles/${v.id}?tab=expenses` },
          h('span', { class: 'rk-car' }, h('b', {}, v.code), h('small', { dir: 'ltr' }, v.plate)),
          h('span', { class: 'rk-bar' }, h('span', { class: c.perOrder !== null ? 'po' : '', style: `inline-size:${Math.max(0, (c.net / max) * 100)}%` }), h('b', { dir: 'ltr' }, money(c.net))),
          h('span', { class: 'rk-calc' }, num(c.orders.matched)),
          h('span', { class: 'rk-po' }, c.perOrder !== null ? [h('b', {}, money(c.perOrder)), h('small', {}, ` ${cur()}`)] : h('small', {}, ordersLabel(c.orders.status)))));
      }))) : empty(t('لا تكاليف في هذه الفترة.', 'No costs in this period.'), 'ChartColumn'));
}
