import type { Dashboard } from '../api.js';
import { h, type Child } from '../dom.js';
import { cars, cur, money, num, period as fmtPeriod, t } from '../i18n.js';
import { fleetState, type FleetState } from '../labels.js';
import { can, shell, type App } from '../shell.js';
import { breakdown, empty, meter, netRow, sumCosts, taskList, tasksOf } from './common.js';

/**
 * الرئيسية: ملخص للإدارة. ثلاثة أسئلة بالترتيب: كيف الأسطول الآن؟ كم كلّف في الفترة؟ ما الذي ينتظرني؟
 * الحالات لحظية ولا تتبع الفترة، والتكلفة تتبعها؛ لذلك يُكتب «الآن» واسم الفترة صراحة.
 */
export function homePage(app: App, d: Dashboard) {
  const st = (v: Dashboard['vehicles'][number]) => fleetState(v.opStatus, v.custody);
  const n = (s: FleetState) => d.vehicles.filter((v) => st(v) === s).length;
  const fleet = can(app, 'vehicles.view');
  const list = (s: FleetState) => (fleet ? `#/vehicles?status=${s}` : '#/dashboard');
  const working = n('working'), available = n('available'), stopped = n('stopped'), reserved = n('reserved');
  const returning = d.vehicles.filter((v) => st(v) === 'working' && v.custody?.status === 'RETURN_REQUESTED').length;
  const inRepair = d.vehicles.filter((v) => v.opStatus === 'IN_REPAIR').length;
  const pend = d.totals?.pending;

  const kpi = (href: string, cls: string, label: Child, value: Child, sub: string) =>
    h('a', { class: `kpi ${cls}`, href }, h('span', { class: 'kpi-l' }, label), h('b', { class: 'kpi-v' }, value), h('span', { class: 'kpi-s' }, sub));
  const state = (s: FleetState, label: string, count: number, sub: string) =>
    kpi(list(s), `st-${s}`, [h('i', { class: 'dot', 'aria-hidden': 'true' }), label], num(count), sub);

  const band = h('section', { class: 'panel-x kband', 'aria-label': t('حالة الأسطول الآن وتكلفة الفترة', 'Fleet status now and period cost') },
    h('div', { class: `kpis ${d.totals ? '' : 'no-cost'}` },
      state('working', t('عاملة', 'Working'), working, returning ? t(`مع مندوب، منها ${num(returning)} طلب تسليم`, `With drivers, ${num(returning)} return requested`) : t('مع مندوب', 'With drivers')),
      state('available', t('متاحة', 'Available'), available, t('صالحة وبلا مندوب', 'Roadworthy, no driver')),
      state('stopped', t('متوقفة', 'Stopped'), stopped, inRepair ? t(`منها ${num(inRepair)} قيد الإصلاح`, `${num(inRepair)} in repair`) : t('خارج التشغيل', 'Out of operation')),
      d.totals ? kpi('#/expenses?v=vehicles', 'k-money', t(`صافي التكلفة، ${fmtPeriod(d)}`, `Net cost, ${fmtPeriod(d)}`),
        [h('bdi', { dir: 'ltr' }, money(d.totals.net)), h('small', {}, cur())],
        pend?.count ? t(`المعتمد فقط، و${num(pend.count)} معلّقة بقيمة ${money(pend.amount)}`, `Approved only, ${num(pend.count)} pending worth ${money(pend.amount)}`) : t('المعتمد فقط، ولا شيء معلّق', 'Approved only, nothing pending')) : null),
    h('p', { class: 'kfoot' }, h('b', {}, t(`${cars(d.vehicles.length)} الآن:`, `${cars(d.vehicles.length)} now:`)), ' ',
      t(`${num(working)} عاملة، ${num(available)} متاحة، ${num(stopped)} متوقفة`, `${num(working)} working, ${num(available)} available, ${num(stopped)} stopped`),
      reserved ? [t('، و', ', '), h(fleet ? 'a' : 'span', { class: 'link', href: fleet ? list('reserved') : undefined }, t(`${num(reserved)} بانتظار الاستلام`, `${num(reserved)} awaiting pickup`)),
        h('span', { class: 'kfoot-why' }, t(' (أُسندت لمندوب ولم يستلمها بعد)', ' (assigned, not picked up yet)'))] : null));

  const tasks = tasksOf(app, d);
  const todo = h('section', { class: 'panel-x todo', 'aria-labelledby': 'td-t' },
    h('div', { class: 'px-h' }, h('h2', { id: 'td-t' }, t('يحتاج إجراء', 'Needs action')),
      tasks.length > 3 ? h('a', { class: 'link', href: '#/tasks' }, t(`عرض الكل (${num(tasks.length)})`, `View all (${num(tasks.length)})`)) : null),
    tasks.length ? taskList(tasks.slice(0, 3)) : empty(t('لا شيء ينتظر الآن.', 'Nothing waiting right now.')));

  return shell(app, '#/dashboard', { title: t('ملخص الأسطول', 'Fleet summary'), period: true },
    band, h('div', { class: `home-grid ${d.totals ? '' : 'solo'}` }, d.totals ? costPanel(app, d) : null, todo));
}

/** مساحة تحليل واحدة: نفس الصافي موزعًا حسب البند أو حسب السيارة. كل سطر يفتح تفصيله. */
function costPanel(app: App, d: Dashboard) {
  let view: 'category' | 'vehicle' = 'category';
  const body = h('div', { class: 'co-body' });
  const toggle = h('div', { class: 'seg sm', role: 'group', 'aria-label': t('طريقة العرض', 'View') });
  const label = { category: t('حسب البند', 'By category'), vehicle: t('حسب السيارة', 'By vehicle') };
  const btns = (['category', 'vehicle'] as const).map((k) => h('button', { type: 'button', onclick: () => { view = k; draw(); } }, label[k]));
  toggle.append(...btns);
  const draw = () => {
    btns[0].setAttribute('aria-pressed', String(view === 'category')); btns[1].setAttribute('aria-pressed', String(view === 'vehicle'));
    body.replaceChildren(view === 'category' ? breakdown(sumCosts(d), d.totals!.net, { href: () => '#/expenses?v=vehicles' }) : byVehicle(app, d));
  };
  draw();
  return h('section', { class: 'panel-x cost', 'aria-labelledby': 'co-t' },
    h('div', { class: 'px-h' }, h('h2', { id: 'co-t' }, t('توزيع التكلفة', 'Cost breakdown'), h('span', { class: 'px-sub' }, fmtPeriod(d))), toggle), body);
}

function byVehicle(app: App, d: Dashboard) {
  const vs = d.vehicles.filter((v) => v.cost).sort((a, b) => b.cost!.net - a.cost!.net);
  const top = vs.slice(0, 5), rest = vs.slice(5);
  const max = Math.max(1, ...top.map((v) => v.cost!.net));
  const open = can(app, 'vehicles.view');
  return h('div', { class: 'brk by-car' },
    h('ul', { class: 'brk-rows' }, top.map((v) => h('li', {}, h(open ? 'a' : 'div', { class: 'brk-row', href: open ? `#/vehicles/${v.id}?tab=expenses` : undefined },
      h('span', { class: 'brk-n' }, t(`السيارة ${v.code}`, `Vehicle ${v.code}`)), meter(v.cost!.net / max), h('b', { class: 'brk-v', dir: 'ltr' }, money(v.cost!.net))))),
      rest.length ? h('li', {}, h('a', { class: 'brk-row rest', href: can(app, 'reports.view') ? '#/reports' : '#/expenses?v=vehicles' },
        h('span', { class: 'brk-n' }, t(`${cars(rest.length)} أخرى`, `${num(rest.length)} others`)), h('span', {}), h('b', { class: 'brk-v', dir: 'ltr' }, money(rest.reduce((a, v) => a + v.cost!.net, 0))))) : null),
    h('dl', { class: 'brk-net' }, netRow(d.totals!.net)));
}

export function tasksPage(app: App, d: Dashboard) {
  const tasks = tasksOf(app, d);
  return shell(app, '#/tasks', { title: t('يحتاج إجراء', 'Needs action'), sub: tasks.length ? t(`${num(tasks.length)} مهام، الأهم أولًا`, `${num(tasks.length)} tasks, most urgent first`) : undefined, back: { href: '#/dashboard', label: t('الرئيسية', 'Home') } },
    h('section', { class: 'panel-x tasks-page' }, tasks.length ? taskList(tasks) : empty(t('لا شيء ينتظر الآن.', 'Nothing waiting right now.'))));
}
