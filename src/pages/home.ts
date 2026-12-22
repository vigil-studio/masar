import type { Dashboard } from '../api.js';
import { h, icon } from '../dom.js';
import { cur, money, num, t } from '../i18n.js';
import { fleetState, type FleetState } from '../labels.js';
import { can, shell, type App } from '../shell.js';
import { costChart, empty, sumCosts, taskList, tasksOf } from './common.js';

/** الرئيسية: أربعة مؤشرات، رسم توزيع التكلفة، وأهم ثلاث مهام. التفاصيل في الأقسام. */
export function homePage(app: App, d: Dashboard) {
  const n = (s: FleetState) => d.vehicles.filter((v) => fleetState(v.opStatus, v.custody) === s).length;
  const kpi = (href: string, cls: string, label: string, value: string, unit?: string) =>
    h('a', { class: `kpi ${cls}`, href },
      h('span', { class: 'kpi-l' }, h('i', { class: 'dot', 'aria-hidden': 'true' }), label),
      h('b', { class: 'kpi-v' }, value, unit ? h('small', {}, unit) : null),
      h('span', { class: 'kpi-go', 'aria-hidden': 'true' }, t('عرض', 'View'), icon('ArrowRight', { size: 14, cls: 'flip' })));
  const fleet = can(app, 'vehicles.view');
  const kpis = h('section', { class: 'kpis', 'aria-label': t('المؤشرات', 'Key figures') },
    kpi(fleet ? '#/vehicles?status=working' : '#/dashboard', 'st-working', t('عاملة', 'Working'), num(n('working'))),
    kpi(fleet ? '#/vehicles?status=available' : '#/dashboard', 'st-available', t('متاحة', 'Available'), num(n('available'))),
    kpi(fleet ? '#/vehicles?status=stopped' : '#/dashboard', 'st-stopped', t('متوقفة', 'Stopped'), num(n('stopped'))),
    d.totals ? kpi('#/expenses', 'k-money', t('صافي تكلفة الفترة', 'Net cost, period'), money(d.totals.net), cur()) : null);

  const tasks = tasksOf(app, d);
  const todo = h('section', { class: 'blk todo', 'aria-labelledby': 'td-t' },
    h('div', { class: 'blk-h' }, h('h2', { id: 'td-t' }, t('يحتاج إجراء', 'Needs action')),
      tasks.length > 3 ? h('a', { class: 'more', href: '#/tasks' }, t(`عرض الكل (${num(tasks.length)})`, `View all (${num(tasks.length)})`)) : null),
    tasks.length ? taskList(tasks.slice(0, 3)) : empty(t('لا شيء ينتظر الآن.', 'Nothing waiting right now.')));

  const cost = d.totals ? h('section', { class: 'blk cost', 'aria-labelledby': 'co-t' },
    h('div', { class: 'blk-h' }, h('h2', { id: 'co-t' }, t('توزيع التكلفة', 'Where the money went')),
      can(app, 'reports.view') ? h('a', { class: 'more', href: '#/reports' }, t('لكل سيارة', 'Per vehicle')) : null),
    costChart(sumCosts(d), d.totals.net, { ...d.totals.pending, href: app.me.kind === 'OWNER' ? '#/expenses' : undefined })) : null;

  return shell(app, '#/dashboard', { title: t('الأسطول اليوم', 'Fleet today'), period: true },
    kpis, h('div', { class: `home-grid ${cost ? '' : 'solo'}` }, cost, todo));
}

export function tasksPage(app: App, d: Dashboard) {
  const tasks = tasksOf(app, d);
  return shell(app, '#/tasks', { title: t('يحتاج إجراء', 'Needs action'), back: { href: '#/dashboard', label: t('الرئيسية', 'Home') } },
    h('section', { class: 'blk' }, tasks.length ? taskList(tasks) : empty(t('لا شيء ينتظر الآن.', 'Nothing waiting right now.'))));
}
