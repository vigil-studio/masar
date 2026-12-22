import type { Cost, Dashboard } from '../api.js';
import { h, icon } from '../dom.js';
import { cur, money, num, prose, t, tl } from '../i18n.js';
import type { IconName } from '../icons.js';
import type { FleetState } from '../labels.js';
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

/** مبلغ بأرقام جدولية ووحدة أصغر بجانبه */
export function amount(h100: number, cls = '') {
  return h('span', { class: `amt ${cls}` }, h('b', {}, money(h100)), h('small', {}, cur()));
}

/**
 * لوحة السيارة: رقم السيارة كما يُكتب على بابها. العنصر الذي يعرّف كل سيارة في كل الشاشات
 * (القائمة، الساحة، الملخص، الملف، تطبيق المندوب).
 */
export function plate(code: string, opts: { st?: FleetState; size?: 'sm' | 'md' | 'lg' | 'xl'; label?: string } = {}) {
  return h('span', { class: `plate ${opts.size ?? 'md'} ${opts.st ? 'st-' + opts.st : ''}`, 'aria-label': opts.label, role: opts.label ? 'img' : undefined },
    h('b', { dir: 'ltr' }, code));
}

/** رسم توزيع التكلفة: شريط مكدّس واحد + جدول بنود بالمبالغ والنِّسب + التسويات والصافي */
export function costChart(s: Sum, net: number, pending?: { count: number; amount: number; href?: string }) {
  const ps = parts(s);
  const gross = ps.reduce((a, p) => a + p.v, 0);
  const pct = (v: number) => (gross ? Math.round((v / gross) * 100) : 0);
  return h('div', { class: 'cchart' },
    h('div', { class: 'cbar', role: 'img', 'aria-label': ps.map((p) => `${tl(p)} ${money(p.v)} ${cur()}`).join('، ') },
      gross ? ps.filter((p) => p.v > 0).map((p) => h('span', { class: `c-${p.k}`, style: `flex:${p.v}` })) : h('span', { class: 'c-none' })),
    h('ul', { class: 'ckey' }, ps.map((p) => h('li', { class: `c-${p.k} ${p.v ? '' : 'zero'}` },
      h('span', { class: 'ck-name' }, h('i', { 'aria-hidden': 'true' }), tl(p)),
      h('span', { class: 'ck-pct' }, `${pct(p.v)}%`),
      h('b', { class: 'ck-v' }, money(p.v))))),
    h('dl', { class: 'cnet' },
      s.settlements ? [h('div', {}, h('dt', {}, t('قبل التسويات', 'Before settlements')), h('dd', {}, money(gross))),
        h('div', {}, h('dt', {}, t('تسويات مخصومة', 'Settlements deducted')), h('dd', { class: 'neg' }, '−' + money(s.settlements)))] : null,
      h('div', { class: 'tot' }, h('dt', {}, t('الصافي المعتمد', 'Approved net')), h('dd', {}, money(net), h('small', {}, cur())))),
    pending && pending.count ? h(pending.href ? 'a' : 'p', { class: 'pend', href: pending.href },
      icon('Clock', { size: 15 }), h('span', {}, t(`${num(pending.count)} مصروف بانتظار الاعتماد، غير محسوب`, `${num(pending.count)} pending, not counted`)),
      h('b', {}, money(pending.amount), h('small', {}, cur())), pending.href ? icon('ChevronRight', { size: 15, cls: 'flip' }) : null) : null);
}

export type Task = { sev: 'high' | 'mid'; text: string; href: string; icon: IconName; kind: string; act: string; car?: string };
/** ما يحتاج إجراء، مرتبًا بالأهمية: الاعتمادات المعلقة ثم التنبيهات (من الخادم حسب الصلاحية) */
export function tasksOf(app: App, d: Dashboard): Task[] {
  const out: Task[] = [];
  const code = (id: number | null) => (id ? d.vehicles.find((v) => v.id === id)?.code : undefined);
  if (app.me.kind === 'OWNER' && app.approvalsCount) out.push({ sev: 'high', kind: 'APPROVAL', icon: 'ClipboardCheck', href: '#/expenses', act: t('مراجعة', 'Review'),
    text: t(`${num(app.approvalsCount)} مصروف بانتظار اعتمادك`, `${num(app.approvalsCount)} expenses awaiting your approval`) });
  for (const v of d.vehicles.filter((x) => x.custody?.status === 'RETURN_REQUESTED'))
    out.push({ sev: 'high', kind: 'RETURN', icon: 'Undo2', href: `#/vehicles/${v.id}?tab=custody`, act: t('التسليم', 'Return'), car: v.code,
      text: t(`طلب تسليم من ${v.custody!.driver}`, `Return requested by ${v.custody!.driver}`) });
  const rank = (s: string) => (s === 'high' ? 0 : 1);
  const acts: Record<string, string> = { CONTRACT_END: t('العقد', 'Contract'), KM_LIMIT: t('العداد', 'Odometer'), ODOMETER_STALE: t('العداد', 'Odometer'), UNUSABLE: t('البلاغ', 'Issue') };
  for (const a of [...d.alerts].sort((x, y) => rank(x.severity) - rank(y.severity)))
    out.push({ sev: a.severity, kind: a.kind, car: code(a.vehicleId), act: acts[a.kind] ?? t('عرض', 'View'),
      href: a.vehicleId ? `#/vehicles/${a.vehicleId}${a.kind === 'CONTRACT_END' || a.kind === 'KM_LIMIT' ? '?tab=contract' : a.kind === 'UNUSABLE' ? '?tab=issues' : ''}` : a.kind === 'CONTRACT_END' ? '#/contracts' : '#/vehicles',
      text: a.vehicleId ? prose(tl(a)).replace(/^(السيارة|Vehicle)\s+\S+?[:：]\s*/, '') : prose(tl(a)), icon: a.kind === 'UNUSABLE' ? 'TriangleAlert' : a.kind === 'CONTRACT_END' ? 'FileText' : a.kind === 'ODOMETER_STALE' || a.kind === 'KM_LIMIT' ? 'Gauge' : 'CarFront' });
  return out.sort((x, y) => rank(x.sev) - rank(y.sev));
}
export function taskList(tasks: Task[]) {
  return h('ol', { class: 'tasks' }, tasks.map((a, i) => h('li', { class: a.sev, style: `--i:${i}` },
    h('a', { href: a.href },
      h('span', { class: 'tk-ic' }, icon(a.icon, { size: 17 })),
      h('span', { class: 'tk-t' }, a.car ? plate(a.car, { size: 'sm' }) : null, h('span', {}, a.text)),
      h('span', { class: 'tk-act' }, a.act, icon('ChevronRight', { cls: 'flip', size: 15 }))))));
}

export function empty(text: string, ic: IconName = 'CircleCheck') {
  return h('div', { class: 'empty' }, h('span', { class: 'empty-ic' }, icon(ic, { size: 20 })), h('p', {}, text));
}
