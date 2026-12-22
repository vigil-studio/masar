import type { Dashboard } from '../api.js';
import { h, icon } from '../dom.js';
import { cars, cur, money, num, period as fmtPeriod, t } from '../i18n.js';
import { detailLabel, fleetState, stateLabel, type FleetState } from '../labels.js';
import { can, shell, type App } from '../shell.js';
import { costChart, empty, plate, sumCosts, taskList, tasksOf } from './common.js';

/**
 * الرئيسية تجيب عن سؤال واحد: «كيف الأسطول الآن، وكم كلّف في الفترة؟»
 * شريط مؤشرات واحد (ثلاث حالات + صافي التكلفة) وتحته «الساحة»: كل سيارة بلوحتها وحالتها.
 * ثم توزيع التكلفة، وأهم ثلاث مهام. التفاصيل في الأقسام.
 */
export function homePage(app: App, d: Dashboard) {
  const st = (v: Dashboard['vehicles'][number]) => fleetState(v.opStatus, v.custody);
  const n = (s: FleetState) => d.vehicles.filter((v) => st(v) === s).length;
  const fleet = can(app, 'vehicles.view');
  const total = d.vehicles.length;
  const band = h('section', { class: 'kband', 'aria-label': t('حالة الأسطول والتكلفة', 'Fleet status and cost') });
  const hl = (s: string | null) => { if (s) band.setAttribute('data-hl', s); else band.removeAttribute('data-hl'); };

  const kpi = (href: string, cls: FleetState | 'money', label: string, value: Node | string, sub: string | Node | null) =>
    h('a', { class: `kpi ${cls === 'money' ? 'k-money' : 'st-' + cls}`, href,
      onmouseenter: () => hl(cls === 'money' ? null : cls), onmouseleave: () => hl(null), onfocus: () => hl(cls === 'money' ? null : cls), onblur: () => hl(null) },
      h('span', { class: 'kpi-l' }, cls !== 'money' ? h('i', { class: 'dot', 'aria-hidden': 'true' }) : null, label),
      h('b', { class: 'kpi-v' }, value),
      h('span', { class: 'kpi-s' }, sub),
      h('span', { class: 'kpi-go', 'aria-hidden': 'true' }, icon('ArrowRight', { size: 15, cls: 'flip' })));
  const reserved = n('reserved');
  const inRepair = d.vehicles.filter((v) => v.opStatus === 'IN_REPAIR').length;
  const pend = d.totals?.pending;
  band.append(
    h('div', { class: 'kpis' },
      kpi(fleet ? '#/vehicles?status=working' : '#/dashboard', 'working', t('عاملة', 'Working'), num(n('working')), t(`من ${cars(total)}`, `of ${cars(total)}`)),
      kpi(fleet ? '#/vehicles?status=available' : '#/dashboard', 'available', t('متاحة', 'Available'), num(n('available')),
        reserved ? t(`و${num(reserved)} بانتظار الاستلام`, `+${num(reserved)} awaiting pickup`) : t('جاهزة للإسناد', 'Ready to assign')),
      kpi(fleet ? '#/vehicles?status=stopped' : '#/dashboard', 'stopped', t('متوقفة', 'Stopped'), num(n('stopped')),
        inRepair ? t(`منها ${num(inRepair)} قيد الإصلاح`, `${num(inRepair)} in repair`) : n('stopped') ? null : t('لا توقف الآن', 'None stopped')),
      d.totals ? kpi('#/expenses?v=vehicles', 'money', t('صافي تكلفة الفترة', 'Net cost, period'),
        h('span', { class: 'kv-money' }, money(d.totals.net), h('small', {}, cur())),
        pend && pend.count ? t(`${num(pend.count)} معلّق غير محسوب`, `${num(pend.count)} pending, not counted`) : t('المعتمد فقط', 'Approved only')) : null),
    lot(app, d));

  const tasks = tasksOf(app, d);
  const todo = h('section', { class: 'blk todo', 'aria-labelledby': 'td-t' },
    h('div', { class: 'blk-h' }, h('h2', { id: 'td-t' }, t('يحتاج إجراء', 'Needs action'), tasks.length ? h('span', { class: 'n' }, num(tasks.length)) : null),
      tasks.length > 3 ? h('a', { class: 'more', href: '#/tasks' }, t('عرض الكل', 'View all'), icon('ChevronRight', { size: 15, cls: 'flip' })) : null),
    tasks.length ? taskList(tasks.slice(0, 3)) : empty(t('لا شيء ينتظر الآن.', 'Nothing waiting right now.')));

  const cost = d.totals ? h('section', { class: 'blk cost', 'aria-labelledby': 'co-t' },
    h('div', { class: 'blk-h' }, h('h2', { id: 'co-t' }, t('توزيع التكلفة', 'Where the money went')),
      can(app, 'reports.view') ? h('a', { class: 'more', href: '#/reports' }, t('لكل سيارة', 'Per vehicle'), icon('ChevronRight', { size: 15, cls: 'flip' })) : null),
    costChart(sumCosts(d), d.totals.net, { ...d.totals.pending, href: app.me.kind === 'OWNER' ? '#/expenses' : undefined })) : null;

  return shell(app, '#/dashboard', { title: t('الأسطول اليوم', 'Fleet today'), sub: fmtPeriod(d), period: true },
    band, h('div', { class: `home-grid ${cost ? '' : 'solo'}` }, cost, todo));
}

/** الساحة: كل سيارات الأسطول بلوحاتها، ملوّنة بحالتها. الضغط يفتح ملخص السيارة. */
function lot(app: App, d: Dashboard) {
  const order: FleetState[] = ['working', 'reserved', 'available', 'stopped'];
  const vs = [...d.vehicles].sort((a, b) => order.indexOf(fleetState(a.opStatus, a.custody)) - order.indexOf(fleetState(b.opStatus, b.custody)) || Number(a.code) - Number(b.code));
  const present = order.filter((s) => vs.some((v) => fleetState(v.opStatus, v.custody) === s));
  const canOpen = can(app, 'vehicles.view');
  return h('div', { class: 'lot' },
    h('div', { class: 'lot-h' }, h('span', {}, t('الساحة', 'The lot')),
      h('ul', { class: 'legend' }, present.map((s) => h('li', { class: `st-${s}` }, h('i', { class: 'dot', 'aria-hidden': 'true' }), stateLabel(s))))),
    h('ul', { class: 'lot-cars' }, vs.map((v, i) => {
      const s = fleetState(v.opStatus, v.custody);
      const label = t(`السيارة ${v.code}، ${detailLabel(v.opStatus, v.custody)}`, `Vehicle ${v.code}, ${detailLabel(v.opStatus, v.custody)}`);
      const body = [plate(v.code, { st: s }), h('small', {}, detailLabel(v.opStatus, v.custody))];
      return h('li', { class: `st-${s}`, style: `--i:${i}` }, canOpen ? h('a', { href: `#/vehicles?car=${v.id}`, 'aria-label': label, title: label }, body) : h('span', { 'aria-label': label }, body));
    })));
}

export function tasksPage(app: App, d: Dashboard) {
  const tasks = tasksOf(app, d);
  return shell(app, '#/tasks', { title: t('يحتاج إجراء', 'Needs action'), sub: tasks.length ? t(`${num(tasks.length)} مهام، الأهم أولًا`, `${num(tasks.length)} tasks, most urgent first`) : undefined, back: { href: '#/dashboard', label: t('الرئيسية', 'Home') } },
    h('section', { class: 'blk tasks-page' }, tasks.length ? taskList(tasks) : empty(t('لا شيء ينتظر الآن.', 'Nothing waiting right now.'))));
}
