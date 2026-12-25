import type { Cost, Dashboard, VehicleView } from '../api.js';
import { h, icon, type Child } from '../dom.js';
import { countAr, countEn, cur, money, num, prose, sep, t, tl } from '../i18n.js';
import { basisLabel } from '../labels.js';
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

/** شريط تركيب مكدّس. لون الفئة ثابت في كل الشاشات، والخصومات لا تدخل فيه أبدًا. */
export function stack(ps: Part[], opts: { scale?: number; label?: string } = {}) {
  const gross = ps.reduce((a, p) => a + p.v, 0);
  return h('span', { class: `stack ${gross ? '' : 'none'}`, role: opts.label ? 'img' : undefined, 'aria-label': opts.label, 'aria-hidden': opts.label ? undefined : 'true' },
    h('span', { class: 'stack-in', style: `inline-size:${gross ? (opts.scale ?? 1) * 100 : 0}%` },
      ps.filter((p) => p.v > 0).map((p) => h('i', { class: `c-${p.k}`, style: `flex:${p.v} 0 0` }))));
}
export function legend(ps: Part[]) {
  return h('ul', { class: 'cat-key' }, ps.map((p) => h('li', {}, h('i', { class: `sw c-${p.k}`, 'aria-hidden': 'true' }), tl(p))));
}

/** إبراز الفئة نفسها في الشريط عند المرور على سطرها. */
function linkHover(root: HTMLElement) {
  const set = (e: Event) => { const k = (e.target as HTMLElement).closest?.('[data-k]')?.getAttribute('data-k'); if (k && e.type !== 'mouseleave') root.setAttribute('data-hl', k); else root.removeAttribute('data-hl'); };
  for (const ev of ['mouseover', 'mouseleave', 'focusin', 'focusout']) root.addEventListener(ev, ev === 'focusout' ? () => root.removeAttribute('data-hl') : set);
  return root;
}

/** مبلغ بإشارته: السالب بعلامة ناقص صحيحة، والموجب بلا علامة */
export const signed = (x: number) => (x < 0 ? '−' : '') + money(Math.abs(x));
/** الخصم معادلة مكتوبة: إجمالي البنود، ثم ما يُطرح، ثم السيارات المؤرشفة إن وُجد لها مبلغ، ثم الصافي. لا يُرسم كشريط. */
export function deduction(gross: number, settlements: number, net: number, archived = 0) {
  const row = (cls: string, label: Child, v: Child, unit = false) => h('div', { class: cls }, h('dt', {}, label), h('dd', {}, h('bdi', { dir: 'ltr' }, v), unit ? h('small', {}, cur()) : null));
  return h('dl', { class: 'brk-net' },
    row('', t('إجمالي البنود', 'Total of categories'), money(gross)),
    settlements ? row('ded', [t('خصم التسويات', 'Less settlements'), ' ', h('small', {}, t('يُطرح من الإجمالي', 'subtracted from the total'))], '−' + money(settlements)) : null,
    archived ? row('ded', [t('سيارات مؤرشفة', 'Archived vehicles'), ' ', h('small', {}, t('ليست ضمن البنود أعلاه', 'not in the categories above'))], signed(archived)) : null,
    row('tot', t('الصافي المعتمد', 'Approved net'), money(net), true));
}

/** توزيع التكلفة حسب البند. الصافي نفسه يظهر أعلى اللوحة، ولا يُكرر هنا إلا إذا وُجد خصم. */
export function breakdown(s: Sum, net: number, opts: { href?: (k: Part['k']) => string; total?: boolean; archived?: number } = {}) {
  const ps = parts(s);
  const gross = ps.reduce((a, p) => a + p.v, 0);
  return linkHover(h('div', { class: 'brk' },
    h('div', { class: 'brk-bar' }, stack(ps, { label: ps.map((p) => `${tl(p)} ${money(p.v)} ${cur()}`).join(sep()) })),
    h('ul', { class: 'brk-rows' }, ps.map((p) => h('li', { 'data-k': p.k }, h(opts.href ? 'a' : 'div', { class: `brk-row ${p.v ? '' : 'zero'}`, href: opts.href?.(p.k) },
      h('i', { class: `sw c-${p.k}`, 'aria-hidden': 'true' }), h('span', { class: 'brk-n' }, tl(p)),
      h('span', { class: 'brk-p' }, gross ? `${Math.round((p.v / gross) * 100)}%` : '—'), h('b', { class: 'brk-v', dir: 'ltr' }, money(p.v)))))),
    s.settlements || opts.archived ? deduction(gross, s.settlements, net, opts.archived)
      : opts.total ? h('dl', { class: 'brk-net' }, h('div', { class: 'tot' }, h('dt', {}, t('الصافي المعتمد', 'Approved net')), h('dd', {}, h('bdi', { dir: 'ltr' }, money(net)), h('small', {}, cur())))) : null));
}

/** إيجار العقد مع أساس التسعير. المبلغ null لمن لا يملك صلاحيته: يظهر الأساس وحده، لا صفر. */
export function rentText(k: NonNullable<VehicleView['contract']>) {
  const basis = basisLabel(k.pricingBasis);
  if (k.rentAmount != null) return `${money(k.rentAmount)} ${cur()} ${basis}`;
  return basis ? t(`يُحسب ${basis}`, `Charged ${basis}`) : '—';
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
    text: t(`${countAr(app.approvalsCount, 'مصروف واحد', 'مصروفان', 'مصاريف', 'مصروفًا', 'مصروف')} بانتظار اعتمادك`, `${countEn(app.approvalsCount, 'expense', 'expenses')} awaiting your approval`),
    meta: p && p.count === app.approvalsCount ? t(`بقيمة ${money(p.amount)} ${cur()}`, `Worth ${money(p.amount)} ${cur()}`) : undefined });
  for (const v of d.vehicles.filter((x) => x.custody?.status === 'RETURN_REQUESTED'))
    out.push({ sev: 'high', kind: 'RETURN', icon: 'Undo2', href: `#/vehicles/${v.id}?tab=custody`, act: t('فتح العهدة', 'Open custody'),
      text: t(`طلب تسليم من ${v.custody!.driver}`, `Return requested by ${v.custody!.driver}`), meta: car(v.id) });
  const rank = (s: string) => (s === 'high' ? 0 : 1);
  const acts: Record<string, string> = { CONTRACT_END: t('عرض العقد', 'View contract'), KM_LIMIT: t('عرض العقد', 'View contract'), ODOMETER_STALE: t('فتح السيارة', 'Open vehicle'), UNUSABLE: t('عرض البلاغ', 'View issue') };
  for (const a of [...d.alerts].sort((x, y) => rank(x.severity) - rank(y.severity))) {
    const text = prose(tl(a)).replace(/(\d+) day\(s\)/g, (_, n: string) => countEn(Number(n), 'day', 'days'));
    // «... خلال 15 يوم 5 يناير 2027» ← التاريخ سياق، فينزل للسطر الثاني
    const m = a.kind === 'CONTRACT_END' ? /^(.*?(?:يوم|\d+ days?))\s+(.+)$/.exec(text) : null;
    out.push({ sev: a.severity, kind: a.kind, act: acts[a.kind] ?? t('عرض', 'View'), meta: car(a.vehicleId) ?? (m ? t(`تاريخ الانتهاء ${m[2]}`, `End date ${m[2]}`) : undefined),
      href: a.vehicleId ? `#/vehicles/${a.vehicleId}${a.kind === 'CONTRACT_END' || a.kind === 'KM_LIMIT' ? '?tab=contract' : a.kind === 'UNUSABLE' ? '?tab=issues' : ''}` : a.kind === 'CONTRACT_END' ? '#/contracts' : '#/vehicles',
      text: m ? m[1] : text.replace(/^(السيارة|Vehicle)\s+\S+?[:：]\s*/, ''),
      icon: a.kind === 'UNUSABLE' ? 'TriangleAlert' : a.kind === 'CONTRACT_END' ? 'FileText' : a.kind === 'ODOMETER_STALE' || a.kind === 'KM_LIMIT' ? 'Gauge' : 'CarFront' });
  }
  const at = d.attention;
  if (at?.accidents) out.push({ sev: 'mid', kind: 'ACCIDENT', icon: 'TriangleAlert', href: '#/accidents', act: t('عرض الحوادث', 'View accidents'), text: t(`${countAr(at.accidents, 'حادث مفتوح', 'حادثان مفتوحان', 'حوادث مفتوحة', 'حادثًا مفتوحًا', 'حادث مفتوح')}`, countEn(at.accidents, 'open accident', 'open accidents')) });
  if (at?.documents?.expired) out.push({ sev: 'high', kind: 'DOCUMENT', icon: 'FolderOpen', href: '#/documents?status=EXPIRED', act: t('عرض الوثائق', 'View documents'), text: t(countAr(at.documents.expired, 'وثيقة منتهية', 'وثيقتان منتهيتان', 'وثائق منتهية', 'وثيقة منتهية'), countEn(at.documents.expired, 'expired document', 'expired documents')) });
  if (at?.documents?.expiring) out.push({ sev: 'mid', kind: 'DOCUMENT', icon: 'FolderOpen', href: '#/documents?status=EXPIRING', act: t('عرض الوثائق', 'View documents'), text: t(countAr(at.documents.expiring, 'وثيقة قريبة الانتهاء', 'وثيقتان قريبتا الانتهاء', 'وثائق قريبة الانتهاء', 'وثيقة قريبة الانتهاء'), `${countEn(at.documents.expiring, 'document', 'documents')} expiring soon`) });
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
