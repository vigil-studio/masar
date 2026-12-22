import type { Approvals, VehicleView } from '../api.js';
import { h, icon } from '../dom.js';
import { cur, dateTime, day, money, num, period as fmtPeriod, prose, t, tl } from '../i18n.js';
import { basisLabel, custodyLabel, detailLabel, fleetState, issueType, ordersLabel, serviceLabel } from '../labels.js';
import { initials, shell, type App } from '../shell.js';
import { empty, parts } from './common.js';

type Tab = 'overview' | 'contract' | 'custody' | 'issues' | 'expenses';

/** ملف السيارة: رأس (الرقم والحالة والمندوب) + ملخص تكلفة موجز، والتفاصيل في تبويبات تُعرض واحدًا واحدًا. */
export function vehiclePage(app: App, v: VehicleView, ap: Approvals | null) {
  const st = fleetState(v.vehicle.opStatus, v.custody);
  const c = v.cost;
  const openIssues = (v.issues ?? []).filter((i) => i.stage.kind === 'OPEN' || i.stage.kind === 'WORKING').length;
  const mine = (ap?.expenses ?? []).filter((e) => e.vehicle === v.vehicle.code);

  const head = h('section', { class: `vh st-${st}`, 'aria-labelledby': 'vh-num' },
    h('div', { class: 'vh-id' },
      h('span', { class: `plate xl st-${st}` }, h('b', { dir: 'ltr' }, v.vehicle.code)),
      h('div', { class: 'vh-meta' },
        h('h2', { id: 'vh-num', class: 'vh-title' }, `${v.vehicle.make} ${v.vehicle.model}`, h('span', { class: 'vh-year' }, String(v.vehicle.year))),
        h('p', {}, h('span', { class: 'plate-txt', dir: 'ltr' }, v.vehicle.plate), h('span', {}, v.vehicle.ownership === 'OWNED' ? t('مملوكة', 'Owned') : t('مستأجرة', 'Rented')),
          h('span', { class: `pill st-${st}` }, h('i', { class: 'dot', 'aria-hidden': 'true' }), detailLabel(v.vehicle.opStatus, v.custody))))),
    h('div', { class: 'vh-driver' },
      h('span', { class: 'vh-k' }, t('المندوب', 'Driver')),
      v.custody ? h('div', { class: 'person' }, h('span', { class: 'avatar', 'aria-hidden': 'true' }, initials(v.custody.driver)), h('div', {}, h('b', {}, v.custody.driver), h('small', {}, h('bdi', {}, v.custody.driverCode ?? ''), ' · ', custodyLabel(v.custody.status))))
        : h('p', { class: 'none' }, t('بلا مندوب الآن', 'No driver now'))),
    c ? h('div', { class: 'vh-cost', 'data-testid': 'per-order' },
      h('span', { class: 'sr-only' }, t('تكلفة السيارة لكل طلب، قبل أجور المناديب، شامل الضريبة', 'Vehicle cost per order, before driver pay, VAT included')),
      c.perOrder !== null
        ? [h('span', { class: 'vh-k' }, t('تكلفة الطلب', 'Cost per order')), h('b', { class: 'vh-po' }, money(c.perOrder), h('small', {}, cur())),
           h('span', { class: 'vh-eq' }, h('bdi', {}, money(c.net)), ` ${cur()} ÷ `, h('bdi', {}, num(c.orders.matched)), t(' طلب مطابق', ' matched orders'))]
        : [h('span', { class: 'vh-k' }, t('صافي التكلفة', 'Net cost')), h('b', { class: 'vh-po' }, money(c.net), h('small', {}, cur())),
           h('span', { class: 'vh-eq' }, icon('Info', { size: 14 }), t('تكلفة الطلب غير متاحة: ', 'No cost per order: '), ordersLabel(c.orders.status))],
      h('small', { class: 'vh-note' }, t('شامل الضريبة · قبل أجور المناديب · المعتمد فقط', 'VAT incl. · before driver pay · approved only'))) : null);

  const tabs: { id: Tab; ar: string; en: string; n?: number; ok: boolean }[] = [
    { id: 'overview', ar: 'نظرة عامة', en: 'Overview', ok: true },
    { id: 'contract', ar: 'العقد', en: 'Contract', ok: v.contract !== undefined },
    { id: 'custody', ar: 'العهد', en: 'Custody', ok: true },
    { id: 'issues', ar: 'البلاغات', en: 'Issues', n: openIssues, ok: v.issues !== undefined && v.issues !== null },
    { id: 'expenses', ar: 'المصاريف', en: 'Expenses', n: mine.length, ok: !!c },
  ];
  const ok = tabs.filter((x) => x.ok);
  let cur_: Tab = (ok.find((x) => x.id === app.query.get('tab'))?.id) ?? 'overview';
  const panel = h('div', { class: 'tabpanel', role: 'tabpanel', id: 'v-panel', tabindex: '0' });
  const bar = h('div', { class: 'tabs', role: 'tablist', 'aria-label': t('أقسام ملف السيارة', 'Vehicle profile sections') });
  const render = {
    overview: () => overview(v), contract: () => contractTab(v), custody: () => custodyTab(v),
    issues: () => issuesTab(v), expenses: () => expensesTab(app, v, mine),
  };
  function select(id: Tab, focus = false) {
    cur_ = id;
    const qs = new URLSearchParams(app.query); if (id === 'overview') qs.delete('tab'); else qs.set('tab', id);
    history.replaceState(null, '', `#/vehicles/${v.vehicle.id}${qs.toString() ? '?' + qs : ''}`);
    app.query = qs;
    bar.replaceChildren(...ok.map((x, i) => h('button', { type: 'button', role: 'tab', id: `tab-${x.id}`, 'aria-selected': x.id === id ? 'true' : 'false', 'aria-controls': 'v-panel', tabindex: x.id === id ? '0' : '-1',
      onclick: () => select(x.id),
      onkeydown: (e: Event) => {
        const k = (e as KeyboardEvent).key; const rtl = document.dir === 'rtl';
        const step = k === 'ArrowLeft' ? (rtl ? 1 : -1) : k === 'ArrowRight' ? (rtl ? -1 : 1) : 0;
        if (step) { e.preventDefault(); select(ok[(i + step + ok.length) % ok.length].id, true); }
      } }, tl(x), x.n ? h('em', { class: 'count' }, num(x.n)) : null)));
    panel.setAttribute('aria-labelledby', `tab-${id}`);
    panel.replaceChildren(render[id]());
    panel.classList.remove('swap'); void panel.offsetWidth; panel.classList.add('swap');
    if (focus) (bar.querySelector('[aria-selected=true]') as HTMLElement)?.focus();
  }
  select(cur_);

  return shell(app, `#/vehicles/${v.vehicle.id}`, { title: t(`السيارة ${v.vehicle.code}`, `Vehicle ${v.vehicle.code}`), hideTitle: true, period: true, back: { href: '#/vehicles', label: t('الأسطول', 'Fleet') } },
    head, bar, panel);
}

function overview(v: VehicleView) {
  const c = v.cost; const k = v.contract;
  const open = (v.issues ?? []).filter((i) => i.stage.kind === 'OPEN' || i.stage.kind === 'WORKING');
  return h('div', { class: 'ov' },
    c ? h('section', { class: 'blk', 'aria-labelledby': 'ov-c' },
      h('div', { class: 'blk-h' }, h('h2', { id: 'ov-c' }, t('التكلفة المعتمدة', 'Approved cost'), h('span', { class: 'muted' }, fmtPeriod(v))),
        h('a', { class: 'more', href: `#/vehicles/${v.vehicle.id}?tab=expenses` }, t('المصادر', 'Sources'), icon('ChevronRight', { size: 15, cls: 'flip' }))),
      bars(c),
      c.orders.reasons.length ? h('ul', { class: 'reasons' }, c.orders.reasons.map((r) => h('li', {}, prose(tl(r))))) : null) : null,
    h('section', { class: 'blk ov-side', 'aria-label': t('حقائق سريعة', 'Quick facts') },
      h('dl', { class: 'stat' },
        h('div', {}, h('dt', {}, t('العداد', 'Odometer')), h('dd', {}, v.odometer ? [h('b', {}, num(v.odometer.value)), ` ${t('كم', 'km')}`, h('small', {}, dateTime(v.odometer.at))] : '—')),
        k ? h('div', {}, h('dt', {}, t('حد العقد', 'Contract limit')), h('dd', {}, k.kmLimit ? [h('b', {}, num(k.kmLimit)), ` ${t('كم', 'km')} `, h('small', {}, k.kmLimitScope === 'PER_MONTH' ? t('شهريًا', 'per month') : t('للعقد', 'for the contract'))] : '—')) : null,
        k ? h('div', {}, h('dt', {}, t('نهاية العقد', 'Contract ends')), h('dd', {}, h('b', {}, day(k.endDate)))) : null,
        v.issues ? h('div', {}, h('dt', {}, t('بلاغات مفتوحة', 'Open issues')), h('dd', { class: open.length ? 'hot' : '' }, h('b', {}, num(open.length)))) : null,
        h('div', {}, h('dt', {}, t('الملكية', 'Ownership')), h('dd', {}, v.vehicle.ownership === 'OWNED' ? t('مملوكة', 'Owned') : t('مستأجرة', 'Rented')))),
      ));
}

function bars(c: NonNullable<VehicleView['cost']>) {
  const ps = parts(c); const gross = ps.reduce((a, p) => a + p.v, 0);
  return h('div', {},
    h('ul', { class: 'bars' }, ps.map((p) => h('li', { class: `c-${p.k}` },
      h('span', { class: 'bar-l' }, tl(p)),
      h('span', { class: 'bar-t' }, h('span', { class: 'bar-f', style: `inline-size:${gross ? Math.max((p.v / gross) * 100, p.v ? 1.5 : 0) : 0}%` })),
      h('b', { class: 'bar-v' }, money(p.v)), h('span', { class: 'bar-p' }, gross ? `${Math.round((p.v / gross) * 100)}%` : '—')))),
    h('dl', { class: 'cnet' },
      c.settlements ? h('div', {}, h('dt', {}, t('تسويات مخصومة', 'Settlements deducted')), h('dd', { class: 'neg' }, '−' + money(c.settlements))) : null,
      h('div', { class: 'tot' }, h('dt', {}, t('الصافي المعتمد', 'Approved net')), h('dd', {}, money(c.net), h('small', {}, ` ${cur()}`)))),
    c.pending.count ? h('p', { class: 'pend' }, icon('Clock', { size: 15 }), t(`${num(c.pending.count)} مصروف بانتظار الاعتماد غير محسوب · `, `${num(c.pending.count)} pending, not counted · `), h('b', {}, `${money(c.pending.amount)} ${cur()}`)) : null);
}

function contractTab(v: VehicleView) {
  const k = v.contract;
  if (!k) return empty(t('لا عقد ساري في هذه الفترة.', 'No contract in this period.'), 'FileText');
  return h('div', { class: 'two' },
    h('section', { class: 'blk', 'aria-labelledby': 'ct-t' },
      h('div', { class: 'blk-h' }, h('h2', { id: 'ct-t' }, t('العقد', 'Contract'), ' ', h('span', { class: 'muted', dir: 'ltr' }, k.number)), h('span', { class: `tag ${k.active ? 'ok' : ''}` }, k.active ? t('ساري', 'Active') : t('منتهٍ', 'Ended'))),
      h('dl', { class: 'facts' },
        h('dt', {}, t('المكتب', 'Office')), h('dd', {}, k.office),
        h('dt', {}, t('المدة', 'Term')), h('dd', {}, `${day(k.startDate)} – ${day(k.endDate)}`),
        h('dt', {}, t('الإيجار', 'Rent')), h('dd', {}, h('b', {}, money(k.rentAmount)), ` ${cur()} ${basisLabel(k.pricingBasis)}`),
        h('dt', {}, t('حد الكيلومترات', 'Km limit')), h('dd', {}, k.kmLimit ? `${num(k.kmLimit)} ${t('كم', 'km')} ${k.kmLimitScope === 'PER_MONTH' ? t('شهريًا', 'per month') : t('للعقد', 'for the contract')}` : '—'),
        h('dt', {}, t('عداد البداية', 'Start odometer')), h('dd', {}, k.startOdometer != null ? `${num(k.startOdometer)} ${t('كم', 'km')}` : '—'))),
    h('section', { class: 'blk', 'aria-labelledby': 'sv-t' },
      h('div', { class: 'blk-h' }, h('h2', { id: 'sv-t' }, t('الخدمات المشمولة', 'Included services'))),
      k.services.length ? h('ul', { class: 'services' }, k.services.map((s) => h('li', {}, icon('Check', { size: 16 }), h('div', {}, h('b', {}, s.label ?? serviceLabel(s.type)), s.terms ? h('small', {}, s.terms) : null))))
        : h('p', { class: 'muted' }, t('لا خدمات مسجلة.', 'No services recorded.'))));
}

function custodyTab(v: VehicleView) {
  const hist = v.custodyHistory ?? [];
  return h('div', { class: 'two' },
    h('section', { class: 'blk', 'aria-labelledby': 'cu-t' },
      h('div', { class: 'blk-h' }, h('h2', { id: 'cu-t' }, t('العهدة الحالية', 'Current custody'))),
      v.custody ? h('div', { class: 'person lg' }, h('span', { class: 'avatar lg', 'aria-hidden': 'true' }, initials(v.custody.driver)), h('div', {}, h('b', {}, v.custody.driver), h('small', { dir: 'ltr' }, v.custody.driverCode ?? ''), h('span', { class: 'tag' }, custodyLabel(v.custody.status))))
        : h('p', { class: 'muted' }, t('لا توجد عهدة مفتوحة.', 'No open custody.'))),
    h('section', { class: 'blk', 'aria-labelledby': 'hs-t' },
      h('div', { class: 'blk-h' }, h('h2', { id: 'hs-t' }, t('سجل العهد', 'Custody history'))),
      hist.length ? h('ol', { class: 'timeline' }, hist.map((x) => h('li', { class: x.endAt ? 'done' : 'now' },
        h('i', { class: 'tl-dot', 'aria-hidden': 'true' }),
        h('div', {}, h('b', {}, x.driver), ' ', h('small', { dir: 'ltr', class: 'muted' }, x.driverCode ?? ''), h('span', { class: 'tag' }, custodyLabel(x.status))),
        h('small', { class: 'muted' }, x.startAt ? day(x.startAt) : day(x.assignedAt), ' – ', x.endAt ? day(x.endAt) : t('الآن', 'now')))))
        : h('p', { class: 'muted' }, t('لا سجل.', 'No history.'))));
}

function issuesTab(v: VehicleView) {
  const is = v.issues ?? [];
  if (!is.length) return empty(t('لا بلاغات لهذه السيارة.', 'No issues for this vehicle.'));
  return h('section', { class: 'blk' }, issueRows(is));
}
export function issueRows(is: NonNullable<VehicleView['issues']>, withVehicle?: (i: NonNullable<VehicleView['issues']>[number]) => HTMLElement | null) {
  return h('ul', { class: withVehicle ? 'issue-list with-car' : 'issue-list' }, is.map((i) => h('li', { class: `k-${i.stage.kind.toLowerCase()}` },
    h('span', { class: 'iss-no', dir: 'ltr' }, `#${i.number}`),
    withVehicle ? withVehicle(i) : null,
    h('div', { class: 'iss-main' }, h('b', {}, issueType(i.type), i.unusable ? h('span', { class: 'flag' }, t('لا تصلح للاستخدام', 'Unusable')) : null), h('span', { dir: 'auto' }, i.description)),
    h('span', { class: 'iss-stage' }, h('i', { class: 'dot', 'aria-hidden': 'true' }), tl(i.stage)),
    h('small', { class: 'muted iss-d' }, day(i.createdAt)))));
}

function expensesTab(app: App, v: VehicleView, mine: Approvals['expenses']) {
  const c = v.cost!;
  return h('div', { class: 'two' },
    h('section', { class: 'blk', 'aria-labelledby': 'ex-t' },
      h('div', { class: 'blk-h' }, h('h2', { id: 'ex-t' }, t('حسب البند', 'By category')), h('span', { class: 'muted' }, fmtPeriod(v))),
      bars(c)),
    app.me.kind === 'OWNER' ? h('section', { class: 'blk', 'aria-labelledby': 'ep-t' },
      h('div', { class: 'blk-h' }, h('h2', { id: 'ep-t' }, t('بانتظار اعتمادك', 'Awaiting your approval'))),
      mine.length ? h('ul', { class: 'mini-list' }, mine.map((e) => h('li', {},
        h('a', { href: `#/expenses?e=${e.id}` }, h('span', {}, h('b', {}, tl(e.category)), h('small', {}, day(e.serviceStart))), h('b', {}, money(e.total)), icon('ChevronRight', { cls: 'flip', size: 15 })))))
        : h('p', { class: 'muted' }, t('لا مصاريف معلّقة لهذه السيارة.', 'No pending expenses for this vehicle.'))) : null);
}
