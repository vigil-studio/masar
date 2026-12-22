import type { Cost, Dashboard } from '../api.js';
import { h, icon } from '../dom.js';
import { cur, money, num, prose, t, tl } from '../i18n.js';
import type { IconName } from '../icons.js';
import type { App } from '../shell.js';

export type Part = { k: 'rent' | 'fuel' | 'repair' | 'other'; ar: string; en: string; v: number };
type Sum = Pick<Cost, 'rent' | 'fuel' | 'repair' | 'other' | 'settlements'>;

export function sumCosts(d: Dashboard): Sum {
  const s = { rent: 0, fuel: 0, repair: 0, other: 0, settlements: 0 };
  for (const v of d.vehicles) if (v.cost) { s.rent += v.cost.rent; s.fuel += v.cost.fuel; s.repair += v.cost.repair; s.other += v.cost.other; s.settlements += v.cost.settlements; }
  return s;
}
export function parts(s: Sum): Part[] {
  return [
    { k: 'rent', ar: 'الإيجار', en: 'Rent', v: s.rent }, { k: 'fuel', ar: 'الوقود', en: 'Fuel', v: s.fuel },
    { k: 'repair', ar: 'الإصلاح', en: 'Repair', v: s.repair }, { k: 'other', ar: 'مصاريف أخرى', en: 'Other', v: s.other },
  ];
}

/** رسم توزيع التكلفة: شريط مكدّس واحد + مفتاح بالمبالغ والنِّسب + التسويات والصافي إن وجدت */
export function costChart(s: Sum, net: number, pending?: { count: number; amount: number; href?: string }) {
  const ps = parts(s);
  const gross = ps.reduce((a, p) => a + p.v, 0);
  const pct = (v: number) => (gross ? Math.round((v / gross) * 100) : 0);
  return h('div', { class: 'cchart' },
    h('div', { class: 'cbar', role: 'img', 'aria-label': ps.map((p) => `${tl(p)} ${money(p.v)} ${cur()}`).join('، ') },
      gross ? ps.filter((p) => p.v > 0).map((p, i) => h('span', { class: `c-${p.k}`, style: `flex:${p.v};animation-delay:${i * 60}ms` })) : h('span', { class: 'c-none' })),
    h('ul', { class: 'ckey' }, ps.map((p) => h('li', { class: `c-${p.k}` },
      h('span', { class: 'ck-name' }, h('i', { 'aria-hidden': 'true' }), tl(p)),
      h('b', {}, money(p.v)), h('small', {}, `${pct(p.v)}%`)))),
    h('dl', { class: 'cnet' },
      s.settlements ? [h('dt', {}, t('قبل التسويات', 'Before settlements')), h('dd', {}, money(gross)),
        h('dt', {}, t('تسويات مخصومة', 'Settlements deducted')), h('dd', { class: 'neg' }, '−' + money(s.settlements))] : null,
      h('dt', { class: 'tot' }, t('الصافي', 'Net')), h('dd', { class: 'tot' }, money(net), h('small', {}, ` ${cur()}`))),
    pending && pending.count ? h(pending.href ? 'a' : 'p', { class: 'pend', href: pending.href },
      icon('Clock', { size: 15 }), t(`${num(pending.count)} معلّق غير محسوب · `, `${num(pending.count)} pending, not counted · `), h('b', {}, `${money(pending.amount)} ${cur()}`)) : null);
}

export type Task = { sev: 'high' | 'mid'; text: string; href: string; icon: IconName; kind: string };
/** ما يحتاج إجراء، مرتبًا بالأهمية: الاعتمادات المعلقة ثم التنبيهات (من الخادم حسب الصلاحية) */
export function tasksOf(app: App, d: Dashboard): Task[] {
  const out: Task[] = [];
  if (app.me.kind === 'OWNER' && app.approvalsCount) out.push({ sev: 'high', kind: 'APPROVAL', icon: 'ClipboardCheck', href: '#/expenses', text: t(`${num(app.approvalsCount)} مصروف بانتظار اعتمادك`, `${num(app.approvalsCount)} expenses awaiting your approval`) });
  const ret = d.vehicles.filter((v) => v.custody?.status === 'RETURN_REQUESTED');
  for (const v of ret) out.push({ sev: 'high', kind: 'RETURN', icon: 'CarFront', href: `#/vehicles/${v.id}?tab=custody`, text: t(`السيارة ${v.code}: طلب تسليم من ${v.custody!.driver}`, `Vehicle ${v.code}: return requested by ${v.custody!.driver}`) });
  const rank = (s: string) => (s === 'high' ? 0 : 1);
  for (const a of [...d.alerts].sort((x, y) => rank(x.severity) - rank(y.severity)))
    out.push({ sev: a.severity, kind: a.kind, href: a.vehicleId ? `#/vehicles/${a.vehicleId}${a.kind === 'CONTRACT_END' || a.kind === 'KM_LIMIT' ? '?tab=contract' : ''}` : a.kind === 'CONTRACT_END' ? '#/contracts' : '#/vehicles',
      text: prose(tl(a)), icon: a.kind === 'UNUSABLE' ? 'TriangleAlert' : a.kind === 'CONTRACT_END' ? 'FileText' : a.kind === 'ODOMETER_STALE' || a.kind === 'KM_LIMIT' ? 'Gauge' : 'CarFront' });
  return out.sort((x, y) => rank(x.sev) - rank(y.sev));
}
export function taskList(tasks: Task[]) {
  return h('ol', { class: 'tasks' }, tasks.map((a) => h('li', { class: a.sev },
    h('a', { href: a.href }, h('span', { class: 'tk-ic' }, icon(a.icon, { size: 17 })), h('span', { class: 'tk-t' }, a.text), icon('ChevronRight', { cls: 'flip tk-go', size: 16 })))));
}

export function empty(text: string, ic: IconName = 'CircleCheck') {
  return h('div', { class: 'empty' }, icon(ic), h('p', {}, text));
}
