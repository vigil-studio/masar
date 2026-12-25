import type { Accidents, Approvals, VehicleDocs, VehicleView } from '../api.js';
import { h, icon, type Child } from '../dom.js';
import { countAr, countEn, cur, day, dayOf, money, num, period as fmtPeriod, prose, t, tl } from '../i18n.js';
import { custodyLabel, issueType, opLabel, ordersLabel, serviceLabel } from '../labels.js';
import { backLink, periodControl, replaceUrl, shell, type App } from '../shell.js';
import { accidentRows, documentsTab } from './fleetops.js';
import { breakdown, empty, parts, pendingNote, rentText } from './common.js';

const dot = () => h('span', { class: 'sep', 'aria-hidden': 'true' }, '·');
type Tab = 'overview' | 'contract' | 'custody' | 'issues' | 'accidents' | 'expenses' | 'documents';

/** الخادم يرسل مع ملف السيارة آخر 6 بلاغات وآخر 6 عهد فقط */
const RECENT = 6;
const isOpen = (i: { stage: { kind: string } }) => i.stage.kind === 'OPEN' || i.stage.kind === 'WORKING';
/** بلاغات السيارة: الأحدث من ملفها، ومعها ما بقي مفتوحًا من قائمة الأسطول (فيها كل المفتوح) حتى لا يختفي بلاغ قديم مفتوح. */
function issuesOf(app: App, v: VehicleView) {
  const own = v.issues ?? [];
  if (own.length < RECENT) return { list: own, sure: true };
  const all = app.views?.find((x) => x.vehicle.id === v.vehicle.id)?.issues;
  const ids = new Set(own.map((i) => i.id));
  return { list: all ? [...own, ...all.filter((i) => isOpen(i) && !ids.has(i.id))] : own, sure: !!all };
}

/** ملف السيارة: رأس (الرقم والحالة والمندوب) + ملخص تكلفة موجز، والتفاصيل في تبويبات تُعرض واحدًا واحدًا. */
export function vehiclePage(app: App, v: VehicleView, ap: Approvals | null, acc: Accidents | null = null, docs: VehicleDocs | null = null) {
  const c = v.cost;
  const issues = issuesOf(app, v);
  const openIssues = issues.list.filter(isOpen).length;
  const mine = (ap?.expenses ?? []).filter((e) => e.vehicle === v.vehicle.code);

  const k = v.contract;
  const href = (id: Tab) => `#/vehicles/${v.vehicle.id}?tab=${id}`;
  const fact = (label: string, value: Child, note: Child, cls = '') => h('div', { class: cls }, h('dt', {}, label), h('dd', {}, h('b', {}, value), note ? h('small', {}, note) : null));
  /** من هي السيارة، ثم أربع حقائق لحظية لا تتبع الفترة. الجاهزية التشغيلية والعهدة حقلان منفصلان. */
  const head = h('header', { class: 'vh' },
    h('h1', {}, t(`السيارة ${v.vehicle.code}`, `Vehicle ${v.vehicle.code}`)),
    h('p', { class: 'vh-sub' }, h('bdi', {}, `${v.vehicle.make} ${v.vehicle.model} ${v.vehicle.year}`), dot(), h('bdi', { class: 'vh-plate' }, v.vehicle.plate), dot(), h('span', {}, v.vehicle.ownership === 'OWNED' ? t('مملوكة', 'Owned') : t('مستأجرة', 'Rented'))),
    h('dl', { class: 'vh-facts' },
      fact(t('الحالة التشغيلية', 'Operational status'), [h('i', { class: 'dot', 'aria-hidden': 'true' }), opLabel(v.vehicle.opStatus)], !v.issues ? null : !issues.sure ? t(`مفتوح من آخر ${num(RECENT)} بلاغات: ${num(openIssues)}`, `Open in the latest ${num(RECENT)} issues: ${num(openIssues)}`) : openIssues ? t(`بلاغات مفتوحة: ${num(openIssues)}`, `Open issues: ${num(openIssues)}`) : t('لا بلاغات مفتوحة', 'No open issues'), v.vehicle.opStatus === 'ACTIVE' ? 'st-working' : 'st-stopped'),
      fact(t('المندوب والعهدة', 'Driver and custody'), v.custody ? v.custody.driver : t('بلا مندوب', 'No driver'), v.custody ? [custodyLabel(v.custody.status), v.custody.driverCode ? [' · ', h('bdi', {}, v.custody.driverCode)] : null] : t('لا عهدة مفتوحة', 'No open custody')),
      fact(t('العداد', 'Odometer'), v.odometer ? `${num(v.odometer.value)} ${t('كم', 'km')}` : '—', v.odometer ? t(`قراءة ${dayOf(v.odometer.at)}`, `Read ${dayOf(v.odometer.at)}`) : t('لا قراءة مسجلة', 'No reading')),
      k !== undefined ? fact(t('نهاية العقد', 'Contract ends'), k ? day(k.endDate) : t('لا عقد', 'No contract'), k ? h('bdi', {}, k.number) : null) : null));

  const tabs: { id: Tab; ar: string; en: string; n?: number; ok: boolean }[] = [
    { id: 'overview', ar: 'نظرة عامة', en: 'Overview', ok: true },
    { id: 'contract', ar: 'العقد', en: 'Contract', ok: v.contract !== undefined },
    { id: 'custody', ar: 'العهد', en: 'Custody', ok: true },
    { id: 'issues', ar: 'البلاغات', en: 'Issues', n: openIssues, ok: v.issues !== undefined && v.issues !== null },
    { id: 'accidents', ar: 'الحوادث', en: 'Accidents', n: acc?.items.filter((x) => x.status !== 'CLOSED').length, ok: !!acc },
    { id: 'expenses', ar: 'المصاريف', en: 'Expenses', n: mine.length, ok: !!c },
    { id: 'documents', ar: 'الوثائق', en: 'Documents', n: docs?.types.filter((x) => x.current && ['EXPIRED', 'EXPIRING'].includes(x.current.status)).length, ok: !!docs },
  ];
  const ok = tabs.filter((x) => x.ok);
  const first: Tab = (ok.find((x) => x.id === app.query.get('tab'))?.id) ?? 'overview';
  const panel = h('div', { class: 'tabpanel', role: 'tabpanel', id: 'v-panel', tabindex: '0' });
  const bar = h('div', { class: 'tabs', role: 'tablist', 'aria-label': t('أقسام ملف السيارة', 'Vehicle profile sections') });
  const btns = ok.map((x, i) => h('button', { type: 'button', role: 'tab', id: `tab-${x.id}`, 'aria-controls': 'v-panel',
    onclick: () => select(x.id),
    onkeydown: (e: Event) => {
      const k = (e as KeyboardEvent).key; const rtl = document.dir === 'rtl';
      const step = k === 'ArrowLeft' ? (rtl ? 1 : -1) : k === 'ArrowRight' ? (rtl ? -1 : 1) : 0;
      if (step) { e.preventDefault(); select(ok[(i + step + ok.length) % ok.length].id, true); }
    } }, tl(x), x.n ? h('em', { class: 'count' }, num(x.n)) : null));
  bar.append(...btns);
  const render = {
    overview: () => overview(app, v, issues, href), contract: () => contractTab(v), custody: () => custodyTab(v),
    issues: () => issuesTab(issues.list),
    accidents: () => h('section', { class: 'panel-x lst', 'aria-label': t('الحوادث', 'Accidents') }, acc?.items.length ? accidentRows(acc.items, false) : empty(t('لا حوادث لهذه السيارة.', 'No accidents for this vehicle.'))),
    documents: () => documentsTab(app, v, docs!), expenses: () => expensesTab(app, v, mine, !!ap && (ap.expensesTotal ?? 0) > ap.expenses.length),
  };
  function select(id: Tab, focus = false) {
    const qs = new URLSearchParams(app.query); if (id === 'overview') qs.delete('tab'); else qs.set('tab', id);
    const here = `#/vehicles/${v.vehicle.id}`;
    if (replaceUrl(here, here + (qs.toString() ? '?' + qs : ''))) app.query = qs;
    paint(id, focus);
  }
  /** يعرض التبويب فقط. البناء الأول يستدعيه بلا لمس للرابط. */
  function paint(id: Tab, focus = false) {
    // الأزرار ثابتة وتتغير حالتها فقط، فينتقل المؤشر بحركته
    btns.forEach((b, i) => { const on = ok[i].id === id; b.setAttribute('aria-selected', String(on)); b.setAttribute('tabindex', on ? '0' : '-1'); });
    panel.setAttribute('aria-labelledby', `tab-${id}`);
    panel.replaceChildren(render[id]());
    panel.classList.remove('swap'); void panel.offsetWidth; panel.classList.add('swap');
    if (focus) (bar.querySelector('[aria-selected=true]') as HTMLElement)?.focus();
  }
  paint(first);
  const back = { href: '#/vehicles', label: t('الأسطول', 'Fleet') };

  return shell(app, `#/vehicles/${v.vehicle.id}`, { title: t(`السيارة ${v.vehicle.code}`, `Vehicle ${v.vehicle.code}`), bare: true, cls: 's2 s2-car', back },
    h('div', { class: 'band' }, backLink(back), head, bar), panel);
}

function overview(app: App, v: VehicleView, issues: ReturnType<typeof issuesOf>, href: (id: Tab) => string) {
  const c = v.cost; const k = v.contract;
  const open = issues.list.filter(isOpen);
  const row = (label: string, value: Child) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
  return h('div', { class: `ov ${c ? '' : 'solo'}` },
    c ? h('section', { class: 'panel-x', 'aria-labelledby': 'ov-c' },
      h('div', { class: 'px-h' }, h('h2', { id: 'ov-c' }, t('الملخص المالي', 'Financial summary')), periodControl(app)),
      h('div', { class: 'fin', 'data-testid': 'per-order' },
        h('div', {}, h('span', {}, t('صافي التكلفة', 'Net cost')), h('b', {}, h('bdi', { dir: 'ltr' }, money(c.net)), h('small', {}, cur()))),
        h('div', {}, h('span', {}, t('الطلبات المطابقة', 'Matched orders')), h('b', {}, num(c.orders.matched))),
        h('div', {}, h('span', {}, t('التكلفة لكل طلب', 'Cost per order'), c.perOrder !== null && c.orders.through ? t(` حتى ${day(c.orders.through)}`, ` to ${day(c.orders.through)}`) : null), c.perOrder !== null ? h('b', {}, money(c.perOrder), h('small', {}, cur())) : h('em', {}, t('غير متاحة', 'Not available')))),
      c.perOrder === null ? h('div', { class: 'fin-why' }, icon('Info', { size: 15 }), h('div', {}, h('b', {}, ordersLabel(c.orders.status)), c.orders.reasons.length ? h('ul', {}, c.orders.reasons.map((r) => h('li', {}, prose(tl(r))))) : null)) : null,
      c.perOrder !== null && (c.orders.through || c.orders.notes.length) ? h('div', { class: 'fin-why', 'data-testid': 'order-notes' }, icon('Info', { size: 15 }), h('div', {},
        c.orders.through ? h('span', {}, t(`الفترة لم تنتهِ. حُسبت التكلفة لكل طلب من ${money(c.orders.net)} ${cur()} حتى ${day(c.orders.through)}، وهو آخر يوم في التقارير.`, `The period is still open. Cost per order uses ${money(c.orders.net)} ${cur()} up to ${day(c.orders.through)}, the last reported day.`)) : null,
        c.orders.notes.length ? h('ul', {}, c.orders.notes.map((r) => h('li', {}, prose(tl(r))))) : null)) : null,
      breakdown(c, c.net, { href: () => href('expenses') }),
      h('p', { class: 'px-note' }, t(`المصاريف المعتمدة في ${fmtPeriod(v)}، شامل الضريبة، قبل أجور المناديب.`, `Approved expenses in ${fmtPeriod(v)}, VAT included, before driver pay.`)),
      pendingNote(c.pending, href('expenses'))) : null,
    h('div', { class: 'ov-side' },
      v.issues ? h('section', { class: 'panel-x', 'aria-labelledby': 'ov-i' },
        h('div', { class: 'px-h' }, h('h2', { id: 'ov-i' }, t('البلاغات المفتوحة', 'Open issues')), issues.list.length ? h('a', { class: 'link', href: href('issues') }, v.issues.length < RECENT ? t(`السجل (${num(issues.list.length)})`, `History (${num(issues.list.length)})`) : t('آخر البلاغات', 'Latest issues')) : null),
        open.length ? h('ul', { class: 'ov-iss' }, open.slice(0, 3).map((i) => h('li', { class: `k-${i.stage.kind.toLowerCase()}` },
          h('b', {}, issueType(i.type), ' ', h('bdi', { class: 'muted' }, `#${i.number}`)), h('p', {}, i.description), h('small', {}, h('i', { class: 'dot', 'aria-hidden': 'true' }), tl(i.stage), ' · ', dayOf(i.createdAt)))))
          : h('p', { class: 'px-empty' }, issues.sure ? t('لا بلاغات مفتوحة على هذه السيارة.', 'No open issues on this vehicle.') : t(`لا مفتوح ضمن آخر ${num(RECENT)} بلاغات.`, `None open among the latest ${num(RECENT)} issues.`))) : null,
      k ? h('section', { class: 'panel-x', 'aria-labelledby': 'ov-k' },
        h('div', { class: 'px-h' }, h('h2', { id: 'ov-k' }, t('عقد الإيجار', 'Rental contract')), h('a', { class: 'link', href: href('contract') }, t('تفاصيل العقد', 'Contract details'))),
        h('dl', { class: 'fields' },
          row(t('المكتب', 'Office'), k.office),
          row(t('الإيجار', 'Rent'), rentText(k)),
          row(t('حد الكيلومترات', 'Km limit'), k.kmLimit ? `${num(k.kmLimit)} ${t('كم', 'km')} ${k.kmLimitScope === 'PER_MONTH' ? t('شهريًا', 'per month') : t('للعقد', 'for the contract')}` : '—'),
          row(t('الصيانة الدورية', 'Periodic service'), k.services.some((s) => s.type === 'PERIODIC_MAINTENANCE') ? t('مشمولة، لا تُحسب تكلفة', 'Covered, not a cost') : t('غير مشمولة', 'Not covered')))) : null));
}

const field = (label: string, value: Child) => h('div', {}, h('dt', {}, label), h('dd', {}, value));

function contractTab(v: VehicleView) {
  const k = v.contract;
  if (!k) return h('section', { class: 'panel-x' }, empty(t('لا عقد ساري في هذه الفترة.', 'No contract in this period.'), 'FileText'));
  return h('div', { class: 'ov' },
    h('section', { class: 'panel-x', 'aria-labelledby': 'ct-t' },
      h('div', { class: 'px-h' }, h('h2', { id: 'ct-t' }, t('العقد', 'Contract'), ' ', h('bdi', {}, k.number)), h('span', { class: `state ${k.active ? 'st-working' : ''}` }, h('i', { class: 'dot', 'aria-hidden': 'true' }), k.active ? t('ساري', 'Active') : t('منتهٍ', 'Ended'))),
      h('dl', { class: 'fields' },
        field(t('المكتب', 'Office'), k.office),
        field(t('المدة', 'Term'), t(`من ${day(k.startDate)} إلى ${day(k.endDate)}`, `${day(k.startDate)} to ${day(k.endDate)}`)),
        field(t('الإيجار', 'Rent'), rentText(k)),
        field(t('حد الكيلومترات', 'Km limit'), k.kmLimit ? `${num(k.kmLimit)} ${t('كم', 'km')} ${k.kmLimitScope === 'PER_MONTH' ? t('شهريًا', 'per month') : t('للعقد', 'for the contract')}` : t('بلا حد مسجّل', 'No limit recorded')),
        field(t('عداد البداية', 'Start odometer'), k.startOdometer != null ? `${num(k.startOdometer)} ${t('كم', 'km')}` : t('غير مسجّل', 'Not recorded')))),
    h('section', { class: 'panel-x', 'aria-labelledby': 'sv-t' },
      h('div', { class: 'px-h' }, h('h2', { id: 'sv-t' }, t('الخدمات المشمولة', 'Included services'))),
      k.services.length ? [h('ul', { class: 'ov-iss' }, k.services.map((s) => h('li', {}, h('b', {}, s.label ?? serviceLabel(s.type)), s.terms ? h('p', {}, s.terms) : null))),
        h('p', { class: 'px-note foot' }, t('المشمول بالعقد لا يُحسب تكلفة إضافية على السيارة.', 'Covered work is not added to the vehicle cost.'))]
        : h('p', { class: 'px-empty' }, t('لا خدمات مسجلة.', 'No services recorded.'))));
}

function custodyTab(v: VehicleView) {
  const hist = v.custodyHistory ?? [];
  const now = hist.find((x) => !x.endAt);
  return h('div', { class: 'ov' },
    h('section', { class: 'panel-x', 'aria-labelledby': 'hs-t' },
      h('div', { class: 'px-h' }, h('h2', { id: 'hs-t' }, t('سجل العهد', 'Custody history')), h('span', { class: 'px-sub' }, hist.length < RECENT ? t(countAr(hist.length, 'عهدة واحدة', 'عهدتان', 'عهد', 'عهدة'), countEn(hist.length, 'record', 'records')) : t(`آخر ${num(hist.length)} عهد`, `Latest ${num(hist.length)} records`))),
      hist.length ? h('ol', { class: 'cust' }, hist.map((x) => h('li', { class: x.endAt ? '' : 'now' },
        h('div', {}, h('b', {}, x.driver), x.driverCode ? h('small', {}, h('bdi', {}, x.driverCode)) : null),
        h('span', {}, custodyLabel(x.status)),
        h('span', { class: 'cust-d' }, dayOf(x.startAt ?? x.assignedAt), ' – ', x.endAt ? dayOf(x.endAt) : t('الآن', 'now')))))
        : h('p', { class: 'px-empty' }, t('لا سجل عهد لهذه السيارة.', 'No custody records.'))),
    h('section', { class: 'panel-x', 'aria-labelledby': 'cu-t' },
      h('div', { class: 'px-h' }, h('h2', { id: 'cu-t' }, t('العهدة الحالية', 'Current custody'))),
      v.custody ? h('dl', { class: 'fields' },
        field(t('المندوب', 'Driver'), h('b', {}, v.custody.driver)),
        v.custody.driverCode ? field(t('رمز المندوب', 'Driver code'), h('bdi', {}, v.custody.driverCode)) : null,
        field(t('الحالة', 'Status'), custodyLabel(v.custody.status)),
        now ? field(now.startAt ? t('منذ', 'Since') : t('أُسندت في', 'Assigned on'), dayOf(now.startAt ?? now.assignedAt)) : null)
        : h('p', { class: 'px-empty' }, t('لا توجد عهدة مفتوحة.', 'No open custody.'))));
}

function issuesTab(is: NonNullable<VehicleView['issues']>) {
  if (!is.length) return h('section', { class: 'panel-x' }, empty(t('لا بلاغات لهذه السيارة.', 'No issues for this vehicle.')));
  return h('section', { class: 'panel-x lst', 'aria-label': t('البلاغات', 'Issues') }, issueRows(is));
}
/** صف بلاغ: مع سيارة (صفحة البلاغات، المرحلة عنوان المجموعة) أو مع المرحلة (ملف السيارة). */
export function issueRows(is: NonNullable<VehicleView['issues']>, car?: (i: NonNullable<VehicleView['issues']>[number]) => VehicleView['vehicle']) {
  return h('ul', { class: `issue-list ${car ? 'with-car' : ''}` }, is.map((i) => {
    const c = car?.(i);
    return h('li', { class: `k-${i.stage.kind.toLowerCase()}` },
      c ? h('a', { class: 'iss-car', href: `#/vehicles/${c.id}?tab=issues` }, t(`السيارة ${c.code}`, `Vehicle ${c.code}`)) : h('span', { class: 'iss-stage' }, h('i', { class: 'dot', 'aria-hidden': 'true' }), tl(i.stage)),
      h('div', { class: 'iss-main' }, h('b', {}, issueType(i.type), i.unusable ? [' ', h('span', { class: 'flag' }, t('لا تصلح للاستخدام', 'Unusable'))] : null), h('p', {}, i.description)),
      h('span', { class: 'iss-meta' }, h('bdi', {}, `#${i.number}`), h('small', {}, dayOf(i.createdAt))));
  }));
}

/**
 * ملخص المصاريف: إجمالي كل بند وكيف حُسب. البيانات المتاحة إجماليات لا فواتير، فلا تُعرض كقائمة فواتير.
 * والمعلّق سجلات مفردة؛ يُكتب إن كان له مستند، بلا زر فتح لأن الملف نفسه لا يصل لهذه الواجهة.
 */
function expensesTab(app: App, v: VehicleView, mine: Approvals['expenses'], truncated: boolean) {
  const c = v.cost!; const k = v.contract;
  const gross = parts(c).reduce((a, p) => a + p.v, 0);
  const basis: Record<string, Child> = {
    rent: k ? [t('العقد ', 'Contract '), h('a', { class: 'link', href: `#/vehicles/${v.vehicle.id}?tab=contract` }, h('bdi', {}, k.number)), t('، ', ', '), rentText(k)] : t('لا عقد في الفترة', 'No contract in the period'),
    fuel: t('مجموع الوقود المعتمد', 'Total approved fuel'), repair: t('خارج تغطية العقد فقط. المشمول لا يُحسب.', 'Outside contract cover only. Covered work is not counted.'), other: t('مجموع البنود المعتمدة الأخرى', 'Total of other approved items'),
  };
  const amt = (x: number, neg = false) => h('td', { class: 'r', dir: 'ltr' }, (neg ? '−' : '') + money(x));
  return h('div', { class: 'ov' },
    h('section', { class: 'panel-x', 'aria-labelledby': 'ex-t' },
      h('div', { class: 'px-h' }, h('h2', { id: 'ex-t' }, t('ملخص المصاريف', 'Expense summary')), periodControl(app)),
      h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('البند', 'Category')), h('th', { scope: 'col' }, t('كيف حُسب', 'How it is calculated')), h('th', { scope: 'col', class: 'r' }, `${t('الإجمالي', 'Total')} (${cur()})`))),
        h('tbody', {}, parts(c).map((p) => h('tr', { class: p.v ? '' : 'zero' }, h('th', { scope: 'row' }, h('i', { class: `sw c-${p.k}`, 'aria-hidden': 'true' }), tl(p)), h('td', {}, p.v ? basis[p.k] : t('لا شيء معتمد في الفترة', 'Nothing approved in the period')), amt(p.v))),
          c.settlements ? [h('tr', { class: 'sum' }, h('th', { scope: 'row' }, t('إجمالي البنود', 'Total')), h('td', {}), amt(gross)),
            h('tr', { class: 'ded' }, h('th', { scope: 'row' }, t('خصم التسويات', 'Less settlements')), h('td', {}, t('يُطرح من الإجمالي', 'Subtracted from the total')), amt(c.settlements, true))] : null),
        h('tfoot', {}, h('tr', {}, h('th', { scope: 'row', colspan: 2 }, t('الصافي المعتمد', 'Approved net')), amt(c.net)))),
      h('p', { class: 'px-note foot' }, t(`إجماليات المصاريف المعتمدة في ${fmtPeriod(v)}، شامل الضريبة. لا تتضمن قائمة الفواتير.`, `Totals of approved expenses in ${fmtPeriod(v)}, VAT included. Individual invoices are not listed here.`))),
    h('section', { class: 'panel-x', 'aria-labelledby': 'ep-t' },
      h('div', { class: 'px-h' }, h('h2', { id: 'ep-t' }, t('بانتظار الاعتماد', 'Awaiting approval'), ' ', app.me.kind === 'OWNER' ? h('span', { class: 'px-sub' }, t('كل الفترات', 'All periods')) : null)),
      app.me.kind === 'OWNER' && mine.length ? h('ul', { class: 'mini-list' }, mine.map((e) => h('li', {},
        h('a', { href: `#/expenses?e=${e.id}` }, h('span', {}, h('b', {}, tl(e.category)), h('small', {}, day(e.serviceStart), ' · ', e.hasDocument ? t('مستند مرفق', 'Document attached') : t('بلا مستند', 'No document'))), h('b', { dir: 'ltr' }, money(e.total)), icon('ChevronRight', { cls: 'flip', size: 15 })))))
        : pendingNote(c.pending) ?? h('p', { class: 'px-empty' }, truncated ? t('لا شيء لهذه السيارة ضمن أقدم المصاريف المعلّقة المعروضة.', 'Nothing for this vehicle among the oldest pending expenses shown.') : t('لا مصاريف معلّقة لهذه السيارة.', 'No pending expenses for this vehicle.')),
      truncated ? h('p', { class: 'px-note foot' }, t('القائمة من أقدم المصاريف المعلّقة في الأسطول، وقد يوجد أحدث منها لهذه السيارة.', 'This list comes from the oldest pending expenses in the fleet; newer ones may exist for this vehicle.')) : null));
}
