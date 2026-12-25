import type { Dashboard } from '../api.js';
import { h } from '../dom.js';
import { cars, countAr, countEn, cur, money, num, period as fmtPeriod, t } from '../i18n.js';
import { fleetState, type FleetState } from '../labels.js';
import { can, shell, type App } from '../shell.js';
import { breakdown, empty, legend, parts, signed, stack, sumCosts, taskList, tasksOf } from './common.js';

/**
 * الرئيسية: ملخص للإدارة في عمودين بمعنى واحد لكل عمود.
 * «الأسطول الآن» حالات لحظية وما ينتظر إجراء، و«التكلفة» كل ما يتبع الفترة المختارة.
 */
export function homePage(app: App, d: Dashboard) {
  const st = (v: Dashboard['vehicles'][number]) => fleetState(v.opStatus, v.custody);
  const n = (s: FleetState) => d.vehicles.filter((v) => st(v) === s).length;
  const fleet = can(app, 'vehicles.view');
  const list = (s: FleetState) => (fleet ? `#/vehicles?status=${s}` : '#/dashboard');
  const reserved = n('reserved');
  const returning = d.vehicles.filter((v) => st(v) === 'working' && v.custody?.status === 'RETURN_REQUESTED').length;
  const inRepair = d.vehicles.filter((v) => v.opStatus === 'IN_REPAIR').length;

  const state = (s: FleetState, label: string, sub: string) =>
    h('a', { class: `kpi st-${s}`, href: list(s) }, h('span', { class: 'kpi-l' }, h('i', { class: 'dot', 'aria-hidden': 'true' }), label), h('b', { class: 'kpi-v' }, num(n(s))), h('span', { class: 'kpi-s' }, sub));

  const now = h('section', { class: 'panel-x now', 'aria-labelledby': 'nw-t' },
    h('div', { class: 'px-h' }, h('h2', { id: 'nw-t' }, t('الأسطول الآن', 'Fleet now')), fleet ? h('a', { class: 'link', href: '#/vehicles' }, t(`كل السيارات (${num(d.vehicles.length)})`, `All vehicles (${num(d.vehicles.length)})`)) : null),
    h('div', { class: 'kpis' },
      state('working', t('عاملة', 'Working'), returning ? t(`منها ${num(returning)} طلب تسليم`, `${num(returning)} return requested`) : t('مع مندوب', 'With drivers')),
      state('available', t('متاحة', 'Available'), t('بلا مندوب', 'No driver')),
      state('stopped', t('متوقفة', 'Stopped'), inRepair ? t(`منها ${num(inRepair)} قيد الإصلاح`, `${num(inRepair)} in repair`) : t('خارج التشغيل', 'Out of operation'))),
    h('p', { class: 'kfoot' }, t(`المجموع ${cars(d.vehicles.length)}`, `Total ${cars(d.vehicles.length)}`),
      reserved ? [t('، منها ', ', including '), h(fleet ? 'a' : 'span', { class: 'link', href: fleet ? list('reserved') : undefined }, t(`${num(reserved)} بانتظار الاستلام`, `${num(reserved)} awaiting pickup`)),
        h('span', { class: 'kfoot-why' }, t('، مسندة لمندوب لم يستلمها بعد', ', assigned but not picked up yet'))] : t('، كلها ضمن الحالات الثلاث', ', all in the three states'), '.'));

  const tasks = tasksOf(app, d);
  const todo = h('section', { class: 'panel-x todo', 'aria-labelledby': 'td-t' },
    h('div', { class: 'px-h' }, h('h2', { id: 'td-t' }, t('يحتاج إجراء', 'Needs action')),
      tasks.length > 3 ? h('a', { class: 'link', href: '#/tasks' }, t(`عرض الكل (${num(tasks.length)})`, `View all (${num(tasks.length)})`)) : null),
    tasks.length ? taskList(tasks.slice(0, 3)) : empty(t('لا شيء ينتظر الآن.', 'Nothing waiting right now.')));

  return shell(app, '#/dashboard', { title: t('ملخص الأسطول', 'Fleet summary'), period: true, cls: 's2 s2-home' },
    h('div', { class: `home-grid ${d.totals ? '' : 'solo'}` }, h('div', { class: 'col' }, now, todo), d.totals ? costPanel(app, d) : null));
}

/** مساحة التكلفة: الصافي أولًا، ثم من أين جاء حسب البند أو حسب السيارة. كل سطر يفتح تفصيله. */
function costPanel(app: App, d: Dashboard) {
  let view: 'category' | 'vehicle' = 'category';
  const pend = d.totals!.pending;
  const body = h('div', { class: 'co-body' });
  const label = { category: t('حسب البند', 'By category'), vehicle: t('حسب السيارة', 'By vehicle') };
  const btns = (['category', 'vehicle'] as const).map((k) => h('button', { type: 'button', onclick: () => { view = k; draw(); } }, label[k]));
  const draw = () => {
    btns[0].setAttribute('aria-pressed', String(view === 'category')); btns[1].setAttribute('aria-pressed', String(view === 'vehicle'));
    body.replaceChildren(view === 'category' ? breakdown(sumCosts(d), d.totals!.net, { href: () => '#/expenses?v=vehicles', archived: d.totals!.archivedNet }) : byVehicle(app, d));
  };
  draw();
  return h('section', { class: 'panel-x cost', 'aria-labelledby': 'co-t' },
    h('div', { class: 'px-h' }, h('h2', { id: 'co-t' }, t('التكلفة', 'Cost'), ' ', h('span', { class: 'px-sub' }, fmtPeriod(d))), h('div', { class: 'seg sm', role: 'group', 'aria-label': t('طريقة العرض', 'View') }, btns)),
    h('a', { class: 'kpi k-money', href: '#/expenses?v=vehicles' }, h('span', { class: 'kpi-l' }, t('صافي التكلفة المعتمدة', 'Approved net cost')),
      h('b', { class: 'kpi-v' }, h('bdi', { dir: 'ltr' }, money(d.totals!.net)), h('small', {}, cur())),
      h('span', { class: 'kpi-s' }, pend.count ? t(`لا يشمل ${countAr(pend.count, 'مصروفًا معلّقًا واحدًا', 'مصروفين معلّقين', 'مصاريف معلّقة', 'مصروفًا معلّقًا', 'مصروف معلّق')} بقيمة ${money(pend.amount)}`, `Excludes ${countEn(pend.count, 'pending expense', 'pending expenses')} worth ${money(pend.amount)}`) : t('لا مصاريف معلّقة في الفترة', 'No pending expenses in the period'))),
    body);
}

function byVehicle(app: App, d: Dashboard) {
  const vs = d.vehicles.filter((v) => v.cost).sort((a, b) => b.cost!.net - a.cost!.net);
  const top = vs.slice(0, 5), rest = vs.slice(5);
  const gross = (v: (typeof vs)[number]) => parts(v.cost!).reduce((a, p) => a + p.v, 0);
  const max = Math.max(1, ...top.map(gross));
  const open = can(app, 'vehicles.view');
  return h('div', { class: 'brk by-car' }, legend(parts(top[0]?.cost ?? sumCosts(d))),
    h('ul', { class: 'brk-rows' }, top.map((v) => h('li', {}, h(open ? 'a' : 'div', { class: 'brk-row', href: open ? `#/vehicles/${v.id}?tab=expenses` : undefined },
      h('span', { class: 'brk-n' }, t(`السيارة ${v.code}`, `Vehicle ${v.code}`), v.cost!.settlements ? h('small', {}, t(`بعد خصم ${money(v.cost!.settlements)}`, `after ${money(v.cost!.settlements)} off`)) : null),
      stack(parts(v.cost!), { scale: gross(v) / max }), h('b', { class: 'brk-v', dir: 'ltr' }, money(v.cost!.net))))),
      rest.length ? h('li', {}, h('a', { class: 'brk-row rest', href: can(app, 'reports.view') ? '#/reports' : '#/expenses?v=vehicles' },
        h('span', { class: 'brk-n' }, t(`${cars(rest.length)} أخرى`, countEn(rest.length, 'other', 'others'))), h('span', {}), h('b', { class: 'brk-v', dir: 'ltr' }, money(rest.reduce((a, v) => a + v.cost!.net, 0))))) : null,
      d.totals?.archivedNet ? h('li', {}, h('div', { class: 'brk-row rest' }, h('span', { class: 'brk-n' }, t('سيارات مؤرشفة', 'Archived vehicles')), h('span', {}), h('b', { class: 'brk-v', dir: 'ltr' }, signed(d.totals.archivedNet)))) : null));
}

export function tasksPage(app: App, d: Dashboard) {
  const tasks = tasksOf(app, d);
  return shell(app, '#/tasks', { title: t('يحتاج إجراء', 'Needs action'), sub: tasks.length ? t(`${countAr(tasks.length, 'مهمة واحدة', 'مهمتان', 'مهام', 'مهمة')}${tasks.length > 1 ? '، الأهم أولًا' : ''}`, `${countEn(tasks.length, 'task', 'tasks')}${tasks.length > 1 ? ', most urgent first' : ''}`) : undefined, back: { href: '#/dashboard', label: t('الرئيسية', 'Home') } },
    h('section', { class: 'panel-x tasks-page' }, tasks.length ? taskList(tasks) : empty(t('لا شيء ينتظر الآن.', 'Nothing waiting right now.'))));
}
