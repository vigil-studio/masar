import type { Dashboard, VehicleView } from '../api.js';
import { h } from '../dom.js';
import { cur, day, money, num, t } from '../i18n.js';
import { basisLabel, ordersLabel } from '../labels.js';
import { shell, type App } from '../shell.js';
import { empty } from './common.js';
import { issueRows } from './vehicle.js';

const vlink = (id: number, code: string, tab?: string) => h('a', { class: 'v-chip', href: `#/vehicles/${id}${tab ? '?tab=' + tab : ''}` }, code);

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
  return shell(app, '#/contracts', { title: t('العقود', 'Contracts'), period: true },
    list.length ? h('div', { class: 'rows' },
      h('div', { class: 'row rhead ct', 'aria-hidden': 'true' }, h('span', {}, t('العقد', 'Contract')), h('span', {}, t('السيارات', 'Vehicles')), h('span', {}, t('الإيجار', 'Rent')), h('span', {}, t('ينتهي', 'Ends'))),
      list.map(({ k, cars }) => {
        const left = daysLeft(k.endDate);
        return h('div', { class: `row ct ${left <= 30 ? 'soon' : ''}` },
          h('div', { class: 'r-main' }, h('b', { dir: 'ltr' }, k.number), h('small', {}, k.office)),
          h('div', { class: 'r-cars' }, cars.map((c) => vlink(c.id, c.code, 'contract'))),
          h('div', {}, h('b', {}, money(k.rentAmount)), h('small', {}, ` ${cur()} ${basisLabel(k.pricingBasis)}`)),
          h('div', { class: 'r-end' }, h('b', {}, day(k.endDate)), h('small', {}, left < 0 ? t('منتهٍ', 'Ended') : t(`بعد ${num(left)} يوم`, `in ${num(left)} days`))));
      })) : empty(t('لا عقود في هذه الفترة.', 'No contracts in this period.'), 'FileText'));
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
    box.replaceChildren(rows.length ? h('section', { class: 'blk' }, issueRows(rows, (i) => vlink((i as typeof all[number]).car.id, (i as typeof all[number]).car.code, 'issues')))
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
