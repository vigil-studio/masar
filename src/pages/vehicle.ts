import type { VehicleView } from '../api.js';
import { h, icon } from '../dom.js';
import { cur, dateTime, day, money, num, period as fmtPeriod, prose, t, tl } from '../i18n.js';
import { basisLabel, custodyLabel, detailLabel, fleetState, issueType, ordersLabel, serviceLabel } from '../labels.js';
import { carSide, initials, shell, type App } from '../shell.js';

export function vehiclePage(app: App, v: VehicleView) {
  const st = fleetState(v.vehicle.opStatus, v.custody);
  const c = v.cost;

  const hero = h('section', { class: `v-hero st-${st}`, 'aria-labelledby': 'v-num' },
    h('div', { class: 'v-hero-id' },
      h('a', { href: '#/vehicles', class: 'back' }, icon('ArrowLeft', { size: 16, cls: 'flip' }), t('السيارات', 'Vehicles')),
      h('div', { class: 'v-hero-row' },
        h('span', { class: 'v-bignum', id: 'v-num', 'aria-label': t(`السيارة ${v.vehicle.code}`, `Vehicle ${v.vehicle.code}`) }, v.vehicle.code),
        h('div', { class: 'v-hero-meta' },
          h('span', { class: 'plate-tag', dir: 'ltr' }, v.vehicle.plate),
          h('b', {}, `${v.vehicle.make} ${v.vehicle.model}`, h('span', { class: 'muted' }, ` · ${v.vehicle.year}`)),
          h('span', { class: 'v-state' }, h('i', { class: 'dot' }), detailLabel(v.vehicle.opStatus, v.custody), h('span', { class: 'muted' }, ' · ', v.vehicle.ownership === 'OWNED' ? t('مملوكة', 'Owned') : t('مستأجرة', 'Rented')))))),
    h('figure', { class: 'v-hero-art' }, carSide(), h('figcaption', {}, t('رسم توضيحي', 'Illustration'))));

  // معادلة تكلفة الطلب: أهم سطر في المنتج
  const eq = c ? h('section', { class: 'panel equation o-1', 'aria-labelledby': 'eq-title' },
    h('div', { class: 'panel-head' }, h('h2', { id: 'eq-title' }, t('تكلفة السيارة لكل طلب', 'Vehicle cost per order')), h('span', { class: 'muted' }, fmtPeriod(v))),
    c.perOrder !== null
      ? h('div', { class: 'eq', 'data-testid': 'per-order' },
          h('div', { class: 'eq-term' }, h('b', {}, money(c.net)), h('span', {}, t('ر.س صافي التكلفة', 'SAR net cost'))),
          h('span', { class: 'eq-op', 'aria-hidden': 'true' }, '÷'),
          h('div', { class: 'eq-term' }, h('b', {}, num(c.orders.matched)), h('span', {}, t('طلب مطابق', 'matched orders'))),
          h('span', { class: 'eq-op', 'aria-hidden': 'true' }, '='),
          h('div', { class: 'eq-term result' }, h('b', {}, money(c.perOrder)), h('span', {}, t('ر.س لكل طلب', 'SAR per order'))))
      : h('div', { class: 'eq none', 'data-testid': 'per-order' },
          h('div', { class: 'eq-term' }, h('b', {}, money(c.net)), h('span', {}, t('ر.س صافي التكلفة', 'SAR net cost'))),
          h('div', { class: 'eq-reason' }, icon('Info'), h('span', {}, t('لا تُحسب تكلفة الطلب: ', 'No cost per order: '), ordersLabel(c.orders.status)))),
    h('p', { class: 'eq-note' }, t('شامل ضريبة القيمة المضافة · قبل أجور المناديب · المعتمد فقط', 'VAT included · before driver pay · approved only')),
    c.orders.reasons.length ? h('ul', { class: 'reasons' }, c.orders.reasons.map((r) => h('li', {}, prose(tl(r))))) : null) : null;

  // تفصيل التكلفة بصريًا
  const parts = c ? [
    { k: 'rent', ar: 'الإيجار', en: 'Rent', v: c.rent }, { k: 'fuel', ar: 'الوقود', en: 'Fuel', v: c.fuel },
    { k: 'repair', ar: 'الإصلاح', en: 'Repair', v: c.repair }, { k: 'other', ar: 'مصاريف أخرى', en: 'Other', v: c.other },
  ] : [];
  const gross = parts.reduce((a, p) => a + p.v, 0);
  const breakdown = c ? h('section', { class: 'panel cost-bars o-4', 'aria-labelledby': 'cb-title' },
    h('div', { class: 'panel-head' }, h('h2', { id: 'cb-title' }, t('تفصيل التكلفة المعتمدة', 'Approved cost breakdown'))),
    h('ul', { class: 'bars' }, parts.map((p) => h('li', { class: `c-${p.k}` },
      h('span', { class: 'bar-label' }, t(p.ar, p.en)),
      h('span', { class: 'bar-track' }, h('span', { class: 'bar-fill', style: `inline-size:${gross ? Math.max((p.v / gross) * 100, p.v ? 1.5 : 0) : 0}%` })),
      h('b', { class: 'bar-val' }, money(p.v)),
      h('span', { class: 'bar-pct' }, gross ? `${Math.round((p.v / gross) * 100)}%` : '—'))),
      h('li', { class: 'settle' }, h('span', { class: 'bar-label' }, t('تسويات مخصومة', 'Settlements')), h('span', { class: 'bar-track' }), h('b', { class: 'bar-val' }, c.settlements ? '−' + money(c.settlements) : money(0)), h('span', { class: 'bar-pct' }))),
    h('div', { class: 'net-line' }, h('span', {}, t('الصافي', 'Net')), h('b', {}, money(c.net), ' ', h('small', {}, cur()))),
    c.pending.count ? h('p', { class: 'pending-line static' }, icon('Clock', { size: 16 }), h('span', {}, t(`${num(c.pending.count)} مصروف بانتظار الاعتماد غير محسوب: `, `${num(c.pending.count)} pending, not counted: `), h('b', {}, money(c.pending.amount), ' ', cur()))) : null)
    : h('section', { class: 'panel' }, h('p', { class: 'muted' }, icon('Lock', { size: 16 }), ' ', t('عرض التكاليف غير متاح لدورك.', 'Costs are not available for your role.')));

  // العهدة الحالية
  const custody = h('section', { class: 'panel side-card o-2', 'aria-labelledby': 'cu-title' },
    h('h2', { id: 'cu-title' }, t('العهدة', 'Custody')),
    v.custody ? h('div', { class: 'person' }, h('span', { class: 'avatar lg' }, initials(v.custody.driver)), h('div', {}, h('b', {}, v.custody.driver), h('small', { dir: 'ltr' }, v.custody.driverCode ?? ''), h('span', { class: 'tag' }, custodyLabel(v.custody.status))))
      : h('p', { class: 'muted' }, t('لا توجد عهدة مفتوحة.', 'No open custody.')));

  // العداد
  const k = v.contract;
  const odo = h('section', { class: 'panel side-card o-3', 'aria-labelledby': 'od-title' },
    h('h2', { id: 'od-title' }, t('العداد', 'Odometer')),
    v.odometer ? [h('div', { class: 'odo' }, h('b', {}, num(v.odometer.value)), h('span', {}, t('كم', 'km'))), h('p', { class: 'muted small' }, t('آخر تحديث ', 'Updated '), dateTime(v.odometer.at))] : h('p', { class: 'muted' }, '—'),
    k?.kmLimit ? h('p', { class: 'small' }, t('حد العقد: ', 'Contract limit: '), h('b', {}, `${num(k.kmLimit)} ${t('كم', 'km')}`), ' ', k.kmLimitScope === 'PER_MONTH' ? t('شهريًا', 'per month') : t('للعقد', 'for the contract')) : null);

  // العقد والخدمات المشمولة
  const contract = k === undefined ? null : h('section', { class: 'panel side-card o-7', 'aria-labelledby': 'ct-title' },
    h('h2', { id: 'ct-title' }, t('العقد', 'Contract')),
    k ? [
      h('dl', { class: 'facts' },
        h('dt', {}, t('الرقم', 'Number')), h('dd', { dir: 'ltr' }, k.number),
        h('dt', {}, t('المكتب', 'Office')), h('dd', {}, k.office),
        h('dt', {}, t('المدة', 'Term')), h('dd', {}, `${day(k.startDate)} – ${day(k.endDate)}`),
        h('dt', {}, t('الإيجار', 'Rent')), h('dd', {}, h('b', {}, money(k.rentAmount)), ` ${cur()} ${basisLabel(k.pricingBasis)}`)),
      h('h3', {}, t('الخدمات المشمولة', 'Included services')),
      k.services.length ? h('ul', { class: 'services' }, k.services.map((s) => h('li', {}, icon('Check', { size: 16 }), h('div', {}, h('b', {}, s.label ?? serviceLabel(s.type)), s.terms ? h('small', {}, s.terms) : null))))
        : h('p', { class: 'muted small' }, t('لا خدمات مسجلة.', 'No services recorded.'))]
      : h('p', { class: 'muted' }, t('لا عقد ساري في هذه الفترة.', 'No contract in this period.')));

  // البلاغات
  const issues = v.issues === undefined || v.issues === null ? null : h('section', { class: 'panel o-5', 'aria-labelledby': 'is-title' },
    h('div', { class: 'panel-head' }, h('h2', { id: 'is-title' }, t('البلاغات', 'Issues')), h('span', { class: 'count-pill' }, num(v.issues.length))),
    v.issues.length ? h('ul', { class: 'issue-list' }, v.issues.map((i) => h('li', { class: `k-${i.stage.kind.toLowerCase()}` },
      h('span', { class: 'iss-no', dir: 'ltr' }, `#${i.number}`),
      h('div', { class: 'iss-main' }, h('b', {}, issueType(i.type), i.unusable ? h('span', { class: 'flag' }, t('لا تصلح للاستخدام', 'Unusable')) : null), h('span', {}, i.description)),
      h('span', { class: 'iss-stage' }, h('i', { class: 'dot' }), tl(i.stage)),
      h('small', { class: 'muted' }, day(i.createdAt)))))
      : h('p', { class: 'muted' }, t('لا بلاغات لهذه السيارة.', 'No issues for this vehicle.')));

  // سجل العهد
  const hist = v.custodyHistory?.length ? h('section', { class: 'panel o-6', 'aria-labelledby': 'hs-title' },
    h('div', { class: 'panel-head' }, h('h2', { id: 'hs-title' }, t('سجل العهد', 'Custody history'))),
    h('ol', { class: 'timeline' }, v.custodyHistory.map((x) => h('li', { class: x.endAt ? 'done' : 'now' },
      h('i', { class: 'tl-dot' }),
      h('div', {}, h('b', {}, x.driver), ' ', h('small', { dir: 'ltr', class: 'muted' }, x.driverCode ?? ''), h('span', { class: 'tag' }, custodyLabel(x.status))),
      h('small', { class: 'muted' }, x.startAt ? day(x.startAt) : day(x.assignedAt), ' – ', x.endAt ? day(x.endAt) : t('الآن', 'now')))))) : null;

  return shell(app, `#/vehicles/${v.vehicle.id}`, { title: t(`السيارة ${v.vehicle.code}`, `Vehicle ${v.vehicle.code}`), sub: fmtPeriod(v), period: true },
    hero,
    h('div', { class: 'v-grid' },
      h('div', { class: 'v-main' }, eq, breakdown, issues, hist),
      h('div', { class: 'v-aside' }, custody, odo, contract)));
}
