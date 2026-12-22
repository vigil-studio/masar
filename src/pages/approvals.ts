import { ApiError, type Approvals, type Dashboard } from '../api.js';
import { h, icon } from '../dom.js';
import { cur, dateTime, day, money, num, t, tl } from '../i18n.js';
import { needsServer, shell, toast, type App } from '../shell.js';
import { costChart, sumCosts } from './common.js';

type E = Approvals['expenses'][number];
type Kind = 'all' | 'overrun' | 'nodoc' | 'fuel';

/** المصاريف: «بانتظار الاعتماد» (للمالك، قائمة + تفاصيل) و«حسب السيارة». */
export function expensesPage(app: App, d: Dashboard, a: Approvals | null) {
  type Sub = 'pending' | 'vehicles';
  let sub: Sub = a && app.query.get('v') !== 'vehicles' ? 'pending' : 'vehicles';
  const box = h('div', { class: 'f-stage' });
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': t('العرض', 'View') });
  const draw = () => {
    seg.replaceChildren(...((a ? ['pending', 'vehicles'] : ['vehicles']) as Sub[]).map((k) => h('button', { type: 'button', 'aria-pressed': sub === k ? 'true' : 'false',
      onclick: () => { sub = k; history.replaceState(null, '', k === 'pending' ? '#/expenses' : '#/expenses?v=vehicles'); draw(); } },
      k === 'pending' ? [t('بانتظار الاعتماد', 'Awaiting approval'), h('b', {}, num(a!.expenses.length))] : t('حسب السيارة', 'By vehicle'))));
    box.replaceChildren(sub === 'pending' && a ? pendingView(app, a) : byVehicle(d));
    box.classList.remove('swap'); void box.offsetWidth; box.classList.add('swap');
  };
  draw();
  return shell(app, '#/expenses', { title: t('المصاريف', 'Expenses'), period: true, head: seg }, box);
}

function byVehicle(d: Dashboard) {
  const rows = d.vehicles.filter((v) => v.cost).sort((x, y) => y.cost!.net - x.cost!.net);
  return h('div', { class: 'exp' },
    d.totals ? h('section', { class: 'blk', 'aria-labelledby': 'ex-all' }, h('div', { class: 'blk-h' }, h('h2', { id: 'ex-all' }, t('الأسطول كله', 'Whole fleet'))), costChart(sumCosts(d), d.totals.net, d.totals.pending)) : null,
    h('div', { class: 'rows' },
      h('div', { class: 'row rhead ex', 'aria-hidden': 'true' }, h('span', {}, t('السيارة', 'Vehicle')), h('span', { class: 'r' }, t('الإيجار', 'Rent')), h('span', { class: 'r' }, t('الوقود', 'Fuel')), h('span', { class: 'r' }, t('الإصلاح', 'Repair')), h('span', { class: 'r' }, t('أخرى', 'Other')), h('span', { class: 'r' }, t('الصافي', 'Net'))),
      rows.map((v) => { const c = v.cost!; return h('a', { class: 'row ex', href: `#/vehicles/${v.id}?tab=expenses` },
        h('span', { class: 'r-main' }, h('b', {}, v.code), h('small', { dir: 'ltr' }, v.plate)),
        ...[c.rent, c.fuel, c.repair, c.other].map((x, i) => h('span', { class: 'r', 'data-k': [t('الإيجار', 'Rent'), t('الوقود', 'Fuel'), t('الإصلاح', 'Repair'), t('أخرى', 'Other')][i] }, money(x))),
        h('b', { class: 'r', 'data-k': t('الصافي', 'Net') }, money(c.net), c.pending.count ? h('small', { class: 'pend-s' }, t(` +${num(c.pending.count)} معلّق`, ` +${num(c.pending.count)} pending`)) : null)); })));
}

function pendingView(app: App, a: Approvals) {
  let kind: Kind = 'all';
  let selected: number | null = Number(app.query.get('e')) || Number(sessionStorage.getItem('masar-ap')) || a.expenses[0]?.id || null;
  const isFuel = (e: E) => e.source === 'FUEL_PROVIDER';
  const match = (e: E) => kind === 'all' || (kind === 'overrun' ? e.overrun : kind === 'nodoc' ? e.hasDocument === false : isFuel(e));
  const total = a.expenses.reduce((s, e) => s + e.total, 0);

  const list = h('div', { class: 'ap-list', role: 'listbox', 'aria-label': t('المصاريف المعلقة', 'Pending expenses') });
  const detail = h('div', { class: 'ap-detail', 'aria-live': 'polite' });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': t('تصفية', 'Filter') });

  function drawChips() {
    const defs: [Kind, string, number][] = [
      ['all', t('الكل', 'All'), a.expenses.length],
      ['overrun', t('فوق التقدير', 'Over estimate'), a.expenses.filter((e) => e.overrun).length],
      ['nodoc', t('بلا مستند', 'No document'), a.expenses.filter((e) => e.hasDocument === false).length],
      ['fuel', t('الوقود', 'Fuel'), a.expenses.filter(isFuel).length],
    ];
    chips.replaceChildren(...defs.filter(([k, , n]) => k === 'all' || n > 0).map(([k, l, n]) =>
      h('button', { type: 'button', class: `chip ${k === 'overrun' ? 'warn' : ''}`, 'aria-pressed': kind === k ? 'true' : 'false', onclick: () => { kind = k; drawChips(); drawList(); } }, l, h('b', {}, String(n)))));
  }
  function drawList() {
    const rows = a.expenses.filter(match);
    if (!rows.find((e) => e.id === selected)) selected = rows[0]?.id ?? null;
    list.replaceChildren(...(rows.length ? rows.map((e) => h('button', { type: 'button', role: 'option', class: `ap-item ${e.overrun ? 'overrun' : ''}`, 'aria-selected': e.id === selected ? 'true' : 'false',
      onclick: () => { selected = e.id; sessionStorage.setItem('masar-ap', String(e.id)); history.replaceState(null, '', `#/expenses?e=${e.id}`); drawList(); drawDetail(true); } },
      h('div', { class: 'ap-l' }, h('b', {}, tl(e.category), e.vehicle ? h('span', { class: 'v-chip plate sm' }, h('b', { dir: 'ltr' }, e.vehicle)) : null), h('small', {}, `${day(e.serviceStart)}${e.serviceEnd !== e.serviceStart ? ' – ' + day(e.serviceEnd) : ''}`)),
      h('div', { class: 'ap-r' }, h('b', {}, money(e.total)), e.overrun ? h('small', { class: 'warn-t' }, icon('TriangleAlert', { size: 13 }), t('فوق التقدير', 'Over estimate')) : e.hasDocument === false ? h('small', { class: 'muted' }, t('بلا مستند', 'No document')) : null)))
      : [h('div', { class: 'empty' }, icon('CircleCheck'), h('p', {}, t('لا شيء هنا.', 'Nothing here.')))]));
  }
  function drawDetail(focus = false) {
    const e = a.expenses.find((x) => x.id === selected);
    if (!e) { detail.replaceChildren(h('div', { class: 'empty' }, icon('ClipboardCheck'), h('p', {}, t('اختر مصروفًا لمراجعته.', 'Pick an expense to review.')))); return; }
    const out = h('div');
    const ack = e.overrun ? h('input', { type: 'checkbox', id: `ack-${e.id}` }) as HTMLInputElement : null;
    const note = h('textarea', { id: 'rej-note', rows: 2, placeholder: t('سبب الرفض (مطلوب للرفض)', 'Reason (required to reject)') }) as HTMLTextAreaElement;
    const act = (decision: 'approve' | 'reject') => async () => {
      if (app.isDemo) { toast(needsServer()); return; }
      try {
        const r = await app.backend.decide(e.id, decision, note.value, ack?.checked);
        toast(r.status === 'APPROVED' ? t('تم الاعتماد.', 'Approved.') : t('تم الرفض.', 'Rejected.'), 'ok');
        setTimeout(app.rerender, 600);
      } catch (err) { out.replaceChildren(h('p', { class: 'notice bad', role: 'alert' }, err instanceof ApiError ? tl(err) : t('حدث خطأ.', 'Something went wrong.'))); }
    };
    const diff = e.overrun && e.estimate != null ? e.total - e.estimate : null;
    detail.replaceChildren(h('article', { class: 'ap-card enter' },
      h('header', {},
        h('h2', {}, tl(e.category)),
        h('p', { class: 'ap-desc', dir: 'auto' }, e.description)),
      h('div', { class: 'ap-amount' }, h('b', {}, money(e.total)), h('span', {}, cur()),
        h('small', {}, `${money(e.net)} + ${t('ضريبة', 'VAT')} ${e.vatRateBp != null ? (e.vatRateBp / 100) + '%' : ''} ${money(e.vat)}`)),
      diff != null ? h('div', { class: 'overrun-box' }, icon('TriangleAlert'), h('div', {},
        h('b', {}, t('الفاتورة أعلى من تقدير الإصلاح المعتمد', 'Invoice is above the approved repair estimate')),
        h('p', {}, t('التقدير ', 'Estimate '), h('b', {}, money(e.estimate!)), t(' · الفاتورة ', ' · Invoice '), h('b', {}, money(e.total)), t(' · الفرق ', ' · Difference '), h('b', { class: 'warn-t' }, '+' + money(diff), ' ', cur())))) : null,
      h('dl', { class: 'facts' },
        h('dt', {}, t('السيارة', 'Vehicle')), h('dd', {}, e.vehicle ? h('a', { href: vehicleHref(app, e.vehicle) }, t(`السيارة ${e.vehicle}`, `Vehicle ${e.vehicle}`)) : t('مشترك موزّع', 'Shared, allocated')),
        h('dt', {}, t('فترة الخدمة', 'Service period')), h('dd', {}, `${day(e.serviceStart)}${e.serviceEnd !== e.serviceStart ? ' – ' + day(e.serviceEnd) : ''}`),
        h('dt', {}, t('المستند', 'Document')), h('dd', {}, e.hasDocument ? [icon('FileText', { size: 15 }), ' ', t('مرفق', 'Attached'), e.docDate ? ` · ${day(e.docDate)}` : ''] : h('span', { class: 'warn-t' }, t('بلا مستند', 'No document'), e.docException ? ` — ${e.docException}` : '')),
        h('dt', {}, t('المصدر', 'Source')), h('dd', {}, sourceLabel(e.source)),
        e.createdBy ? [h('dt', {}, t('سجّله', 'Recorded by')), h('dd', {}, h('bdi', {}, e.createdBy), e.createdAt ? h('span', { class: 'muted' }, ` · ${dateTime(e.createdAt)}`) : '')] : null),
      h('div', { class: 'decide' },
        ack ? h('label', { class: 'check', for: `ack-${e.id}` }, ack, h('span', {}, t('أوافق صراحة على الفرق فوق التقدير', 'I explicitly approve the amount over the estimate'))) : null,
        h('div', { class: 'decide-row' },
          h('button', { type: 'button', class: 'btn primary', 'aria-disabled': app.isDemo ? 'true' : undefined, onclick: act('approve') }, icon('Check'), t('اعتماد', 'Approve')),
          h('button', { type: 'button', class: 'btn danger', 'aria-disabled': app.isDemo ? 'true' : undefined, onclick: act('reject') }, icon('X'), t('رفض', 'Reject'))),
        h('label', { class: 'sr-only', for: 'rej-note' }, t('سبب الرفض', 'Rejection reason')), note,
        app.isDemo ? h('p', { class: 'demo-note' }, icon('Lock', { size: 14 }), t('للعرض فقط في هذه النسخة؛ القرار يحتاج النسخة المتصلة.', 'View only in this version; deciding needs the connected version.')) : null,
        out)));
    if (focus && matchMedia('(max-width: 899px)').matches) detail.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
  drawChips(); drawList(); drawDetail();

  const other = a.otherPending.estimates + a.otherPending.settlements;
  return h('div', { class: 'ap' },
      h('section', { class: 'ap-side', 'aria-labelledby': 'ap-t' },
        h('div', { class: 'blk-h' }, h('h2', { id: 'ap-t' }, t('بانتظار قرارك', 'Awaiting your decision')), h('span', { class: 'muted' }, `${money(total)} ${cur()}`)),
        chips, list,
        other ? h('p', { class: 'muted small pad-s' }, t(`وأيضًا ${a.otherPending.estimates} تقدير إصلاح و${a.otherPending.settlements} تسوية في المنصة الكاملة.`, `Also ${a.otherPending.estimates} repair estimates and ${a.otherPending.settlements} settlements in the full platform.`)) : null),
      detail);
}

function sourceLabel(s: string) {
  return ({ MANUAL: t('إدخال يدوي', 'Manual entry'), CONTRACT: t('من العقد', 'From contract'), FUEL_PROVIDER: t('مزوّد الوقود (تجريبي)', 'Fuel provider (demo)'), ISSUE: t('من بلاغ', 'From an issue') } as Record<string, string>)[s] ?? s;
}
function vehicleHref(app: App, code: string) {
  const v = app.dash?.vehicles.find((x) => x.code === code);
  return v ? `#/vehicles/${v.id}` : '#/vehicles';
}
