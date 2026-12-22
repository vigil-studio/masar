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

/** شريط أفقي بلون واحد: الطول يحمل المعنى، والاسم والمبلغ بجانبه. */
export function meter(ratio: number) {
  return h('span', { class: 'meter', 'aria-hidden': 'true' }, h('i', { style: `inline-size:${ratio > 0 ? Math.max(ratio * 100, 1.5) : 0}%` }));
}

/** سطر الصافي: الرقم على نفس عمود المبالغ، والعملة خارجه. */
export function netRow(net: number) {
  return h('div', { class: 'tot' }, h('dt', {}, t('الصافي المعتمد', 'Approved net')), h('dd', {}, h('bdi', { dir: 'ltr' }, money(net)), h('small', {}, cur())));
}

/** توزيع التكلفة حسب البند، ثم التسويات، ثم الصافي. الأسطر تجمع إلى الصافي دائمًا. */
export function breakdown(s: Sum, net: number, opts: { href?: (k: Part['k']) => string; total?: boolean } = {}) {
  const ps = parts(s);
  const gross = ps.reduce((a, p) => a + p.v, 0);
  return h('div', { class: 'brk' },
    h('ul', { class: 'brk-rows' }, ps.map((p) => h('li', {}, h(opts.href ? 'a' : 'div', { class: `brk-row ${p.v ? '' : 'zero'}`, href: opts.href?.(p.k) },
      h('span', { class: 'brk-n' }, tl(p)), meter(gross ? p.v / gross : 0),
      h('span', { class: 'brk-p' }, gross ? `${Math.round((p.v / gross) * 100)}%` : '—'), h('b', { class: 'brk-v', dir: 'ltr' }, money(p.v)))))),
    h('dl', { class: 'brk-net' },
      s.settlements ? h('div', {}, h('dt', {}, t('تسويات مخصومة', 'Settlements deducted')), h('dd', {}, h('bdi', { dir: 'ltr' }, '−' + money(s.settlements)))) : null,
      opts.total === false ? null : netRow(net)));
}

/** المصاريف المعلّقة: تُذكر دائمًا بجانب الصافي ولا تدخل فيه. */
export function pendingNote(p: { count: number; amount: number }, href?: string) {
  if (!p.count) return null;
  return h('p', { class: 'pend-x' }, icon('Clock', { size: 15 }), h('span', {},
    t(`${num(p.count)} بانتظار الاعتماد بقيمة ${money(p.amount)} ${cur()}، غير محسوبة في الصافي. `, `${num(p.count)} pending worth ${money(p.amount)} ${cur()}, not in the net. `),
    href ? h('a', { class: 'link', href }, t('عرض', 'Show')) : null));
}

export type Task = { sev: 'high' | 'mid'; text: string; meta?: string; href: string; icon: IconName; kind: string; act: string };
/** ما يحتاج إجراء، مرتبًا بالأهمية: الاعتمادات المعلقة ثم التنبيهات (من الخادم حسب الصلاحية) */
export function tasksOf(app: App, d: Dashboard): Task[] {
  const out: Task[] = [];
  const car = (id: number | null) => { const v = id ? d.vehicles.find((x) => x.id === id) : undefined; return v ? `${t('السيارة', 'Vehicle')} ${v.code}` : undefined; };
  const p = d.totals?.pending;
  if (app.me.kind === 'OWNER' && app.approvalsCount) out.push({ sev: 'high', kind: 'APPROVAL', icon: 'ClipboardCheck', href: '#/expenses', act: t('مراجعة', 'Review'),
    text: t(`${num(app.approvalsCount)} مصروف بانتظار اعتمادك`, `${num(app.approvalsCount)} expenses awaiting your approval`),
    meta: p && p.count === app.approvalsCount ? t(`بقيمة ${money(p.amount)} ${cur()}`, `Worth ${money(p.amount)} ${cur()}`) : undefined });
  for (const v of d.vehicles.filter((x) => x.custody?.status === 'RETURN_REQUESTED'))
    out.push({ sev: 'high', kind: 'RETURN', icon: 'Undo2', href: `#/vehicles/${v.id}?tab=custody`, act: t('فتح العهدة', 'Open custody'),
      text: t(`طلب تسليم من ${v.custody!.driver}`, `Return requested by ${v.custody!.driver}`), meta: car(v.id) });
  const rank = (s: string) => (s === 'high' ? 0 : 1);
  const acts: Record<string, string> = { CONTRACT_END: t('عرض العقد', 'View contract'), KM_LIMIT: t('عرض العقد', 'View contract'), ODOMETER_STALE: t('فتح السيارة', 'Open vehicle'), UNUSABLE: t('عرض البلاغ', 'View issue') };
  for (const a of [...d.alerts].sort((x, y) => rank(x.severity) - rank(y.severity))) {
    const text = prose(tl(a));
    // «... خلال 15 يوم 5 يناير 2027» ← التاريخ سياق، فينزل للسطر الثاني
    const m = a.kind === 'CONTRACT_END' ? /^(.*?(?:يوم|day\(s\)))\s+(.+)$/.exec(text) : null;
    out.push({ sev: a.severity, kind: a.kind, act: acts[a.kind] ?? t('عرض', 'View'), meta: car(a.vehicleId) ?? (m ? t(`تاريخ الانتهاء ${m[2]}`, `End date ${m[2]}`) : undefined),
      href: a.vehicleId ? `#/vehicles/${a.vehicleId}${a.kind === 'CONTRACT_END' || a.kind === 'KM_LIMIT' ? '?tab=contract' : a.kind === 'UNUSABLE' ? '?tab=issues' : ''}` : a.kind === 'CONTRACT_END' ? '#/contracts' : '#/vehicles',
      text: m ? m[1].replace('day(s)', 'days') : text.replace(/^(السيارة|Vehicle)\s+\S+?[:：]\s*/, ''),
      icon: a.kind === 'UNUSABLE' ? 'TriangleAlert' : a.kind === 'CONTRACT_END' ? 'FileText' : a.kind === 'ODOMETER_STALE' || a.kind === 'KM_LIMIT' ? 'Gauge' : 'CarFront' });
  }
  return out.sort((x, y) => rank(x.sev) - rank(y.sev));
}
/** صفوف مهام: وصف، سياقه، وزر باسمه. الاعتماد وحده بلون الإجراء الأساسي. */
export function taskList(tasks: Task[]) {
  return h('ol', { class: 'tasks' }, tasks.map((a, i) => h('li', { class: a.sev },
    h('span', { class: 'tk-ic' }, icon(a.icon, { size: 17 })),
    h('div', { class: 'tk-t' }, h('b', {}, a.text), a.meta ? h('small', {}, a.meta) : null),
    h('a', { class: `btn sm ${i === 0 && a.kind === 'APPROVAL' ? 'primary' : ''}`, href: a.href }, a.act))));
}

export function empty(text: string, ic: IconName = 'CircleCheck') {
  return h('div', { class: 'empty' }, h('span', { class: 'empty-ic' }, icon(ic, { size: 20 })), h('p', {}, text));
}
