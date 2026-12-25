import { ApiError, type Approvals, type Dashboard } from '../api.js';
import { h, icon, type Child } from '../dom.js';
import { countAr, countEn, cur, dateTime, day, money, num, period as fmtPeriod, sep, t, tl } from '../i18n.js';
import { needsServer, periodControl, replaceUrl, shell, toast, type App } from '../shell.js';
import { parts, signed, stack, sumCosts } from './common.js';

type E = Approvals['expenses'][number];
type Kind = 'all' | 'overrun' | 'nodoc' | 'fuel';

/** المصاريف: «بانتظار الاعتماد» (للمالك، قائمة + تفاصيل) و«حسب السيارة». */
export function expensesPage(app: App, d: Dashboard, a: Approvals | null) {
  type Sub = 'pending' | 'vehicles';
  const HERE = ['#/expenses', '#/approvals'];
  // العدد الكلي من الخادم. القائمة نفسها قد تكون أقصر منه (الخادم يرسل أقدم 500 فقط).
  const pendingTotal = a ? a.expensesTotal ?? a.expenses.length : 0;
  let sub: Sub = a && app.query.get('v') !== 'vehicles' ? 'pending' : 'vehicles';
  const box = h('div', { });
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': t('العرض', 'View') });
  const per = periodControl(app); // المعلّق لا يتبع الفترة، فلا يظهر اختيارها معه
  const draw = () => {
    seg.replaceChildren(...((a ? ['pending', 'vehicles'] : ['vehicles']) as Sub[]).map((k) => h('button', { type: 'button', 'aria-pressed': sub === k ? 'true' : 'false',
      onclick: () => { sub = k; replaceUrl(HERE, k === 'pending' ? '#/expenses' : '#/expenses?v=vehicles'); draw(); } },
      k === 'pending' ? [t('بانتظار الاعتماد', 'Awaiting approval'), h('b', {}, num(pendingTotal))] : t('حسب السيارة', 'By vehicle'))));
    if (per) per.hidden = sub === 'pending';
    box.replaceChildren(sub === 'pending' && a ? pendingView(app, a, HERE) : byVehicle(d));
  };
  draw();
  return shell(app, '#/expenses', { title: t('المصاريف', 'Expenses'), head: [seg, per] }, box);
}

/** جدول مطابقة: كل صف يجمع إلى صافيه، والتذييل يجمع الأسطول. الخصم عمود مستقل بالسالب. */
function byVehicle(d: Dashboard) {
  const rows = d.vehicles.filter((v) => v.cost).sort((x, y) => y.cost!.net - x.cost!.net);
  const s = sumCosts(d);
  const keys = parts(s);
  const pend = d.totals?.pending, archived = d.totals?.archivedNet ?? 0;
  const cell = (x: number, neg = false) => h('td', { class: `r ${x ? '' : 'nil'}`, dir: 'ltr' }, x ? (neg ? '−' : '') + money(x) : '0.00');
  const small = (c: Parameters<typeof parts>[0]) => h('td', { class: 'xt-mini' }, stack(parts(c)), h('small', {}, [...parts(c).filter((p) => p.v).map((p) => `${tl(p)} ${money(p.v)}`), ...(c.settlements ? [`${t('خصم', 'less')} ${money(c.settlements)}`] : [])].join(sep())));
  return h('section', { class: 'panel-x lst', 'aria-labelledby': 'xv-t' },
    h('div', { class: 'px-h' }, h('h2', { id: 'xv-t' }, t('ملخص المصاريف لكل سيارة', 'Expense summary by vehicle'), ' ', h('span', { class: 'px-sub' }, `${fmtPeriod(d)}، ${cur()}`))),
    h('table', { class: 'xt' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('السيارة', 'Vehicle')), keys.map((p) => h('th', { scope: 'col', class: 'r' }, h('i', { class: `sw c-${p.k}`, 'aria-hidden': 'true' }), ' ', p.k === 'other' ? t('أخرى', 'Other') : tl(p))),
        h('th', { scope: 'col', class: 'r' }, t('الخصم', 'Deducted')), h('th', { scope: 'col', class: 'r' }, t('الصافي', 'Net')))),
      h('tbody', {}, rows.map((v) => { const c = v.cost!; return h('tr', {},
        h('th', { scope: 'row' }, h('a', { href: `#/vehicles/${v.id}?tab=expenses` }, t(`السيارة ${v.code}`, `Vehicle ${v.code}`)), c.pending.count ? h('small', {}, t(`${num(c.pending.count)} معلّق بقيمة ${money(c.pending.amount)}`, `${num(c.pending.count)} pending, ${money(c.pending.amount)}`)) : null),
        parts(c).map((p) => cell(p.v)), cell(c.settlements, true), h('td', { class: 'r net', dir: 'ltr' }, money(c.net)), small(c)); })),
      // المؤرشفة لا صف لها في الجدول وبنودها لا تصل، لكن صافيها جزء من صافي الأسطول: تُكتب سطرًا مستقلًا فيبقى الجمع صحيحًا
      d.totals ? h('tfoot', {}, h('tr', {}, h('th', { scope: 'row' }, archived ? t('السيارات أعلاه', 'Vehicles above') : t('الأسطول كله', 'Whole fleet')), keys.map((p) => cell(p.v)), cell(s.settlements, true), h('td', { class: 'r net', dir: 'ltr' }, money(d.totals.net - archived)), small(s)),
        archived ? [h('tr', { class: 'xt-arch' }, h('th', { scope: 'row', colspan: keys.length + 2 }, t('سيارات مؤرشفة', 'Archived vehicles')), h('td', { class: 'r net', dir: 'ltr' }, signed(archived))),
          h('tr', { class: 'xt-all' }, h('th', { scope: 'row', colspan: keys.length + 2 }, t('الأسطول كله', 'Whole fleet')), h('td', { class: 'r net', dir: 'ltr' }, money(d.totals.net)))] : null) : null),
    h('p', { class: 'px-note foot' }, t('إجماليات المصاريف المعتمدة، شاملة الضريبة.', 'Totals of approved expenses, VAT included.'), pend?.count ? t(` المعلّق (${num(pend.count)} بقيمة ${money(pend.amount)}) غير محسوب.`, ` Pending items (${num(pend.count)}, ${money(pend.amount)}) are not counted.`) : ''));
}

function pendingView(app: App, a: Approvals, here: string[]) {
  let kind: Kind = 'all';
  let selected: number | null = Number(app.query.get('e')) || Number(sessionStorage.getItem('masar-ap')) || a.expenses[0]?.id || null;
  const isFuel = (e: E) => e.source === 'FUEL_PROVIDER';
  const match = (e: E) => kind === 'all' || (kind === 'overrun' ? e.overrun : kind === 'nodoc' ? e.hasDocument === false : isFuel(e));
  const shownSum = a.expenses.reduce((s, e) => s + e.total, 0);
  // الخادم يرسل أقدم 500 معلّق مع العدد الكلي. إن كانت القائمة أقصر من الكل، فالمجموع والفلاتر لما يظهر فقط ويُقال ذلك.
  const totalCount = a.expensesTotal ?? a.expenses.length;
  const truncated = totalCount > a.expenses.length;

  const list = h('div', { class: 'ap-list', role: 'listbox', 'aria-label': t('المصاريف المعلقة', 'Pending expenses') });
  const detail = h('div', { class: 'ap-detail', 'aria-live': 'polite' });
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': t('تصفية', 'Filter') });

  function drawChips() {
    const defs: [Kind, string, number][] = [
      ['all', t('الكل', 'All'), totalCount],
      ['overrun', t('فوق التقدير', 'Over estimate'), a.expenses.filter((e) => e.overrun).length],
      ['nodoc', t('بلا مستند', 'No document'), a.expenses.filter((e) => e.hasDocument === false).length],
      ['fuel', t('الوقود', 'Fuel'), a.expenses.filter(isFuel).length],
    ];
    chips.replaceChildren(...defs.filter(([k, , n]) => k === 'all' || n > 0).map(([k, l, n]) =>
      h('button', { type: 'button', class: `chip ${k === 'overrun' ? 'warn' : ''}`, 'aria-pressed': kind === k ? 'true' : 'false', onclick: () => { kind = k; drawChips(); drawList(); drawDetail(); } }, l, h('b', {}, num(n)))));
  }
  let rows: E[] = [];
  const opts = () => [...list.querySelectorAll<HTMLElement>('[role=option]')];
  /** قائمة اختيار بنقطة توقف واحدة للوحة المفاتيح: التركيز على المختار، والأسهم تنقل الاختيار. */
  function mark(focus = false) {
    opts().forEach((b, i) => {
      const on = rows[i].id === selected;
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
  }
  function pick(e: E, focus = false) {
    selected = e.id; sessionStorage.setItem('masar-ap', String(e.id)); replaceUrl(here, `#/expenses?e=${e.id}`);
    mark(focus); drawDetail(!focus);
  }
  function drawList() {
    rows = a.expenses.filter(match);
    if (!rows.find((e) => e.id === selected)) selected = rows[0]?.id ?? null;
    list.replaceChildren(...(rows.length ? rows.map((e, i) => h('button', { type: 'button', role: 'option', class: `ap-item ${e.overrun ? 'overrun' : ''}`,
      onclick: () => pick(e),
      onkeydown: (ev: Event) => {
        const k = (ev as KeyboardEvent).key;
        const to = k === 'ArrowDown' ? i + 1 : k === 'ArrowUp' ? i - 1 : k === 'Home' ? 0 : k === 'End' ? rows.length - 1 : -1;
        if (to < 0 || to >= rows.length || to === i) return;
        ev.preventDefault(); pick(rows[to], true);
      } },
      h('div', { class: 'ap-l' }, h('b', {}, tl(e.category), ' ', e.vehicle ? h('span', {}, t(`السيارة ${e.vehicle}`, `Vehicle ${e.vehicle}`)) : null), h('small', {}, `${day(e.serviceStart)}${e.serviceEnd !== e.serviceStart ? ' – ' + day(e.serviceEnd) : ''}`)),
      h('div', { class: 'ap-r' }, h('b', { dir: 'ltr' }, money(e.total)), e.overrun ? h('small', { class: 'warn-t' }, icon('TriangleAlert', { size: 13 }), t('فوق التقدير', 'Over estimate')) : e.hasDocument === false ? h('small', { class: 'muted' }, t('بلا مستند', 'No document')) : null)))
      : [h('div', { class: 'empty' }, h('p', {}, t('لا شيء هنا.', 'Nothing here.')))]));
    mark();
  }
  function drawDetail(scroll = false) {
    const e = a.expenses.find((x) => x.id === selected);
    if (!e) { detail.replaceChildren(h('div', { class: 'empty' }, h('p', {}, t('اختر مصروفًا لمراجعته.', 'Pick an expense to review.')))); return; }
    const out = h('div');
    const err = (id: string) => h('p', { class: 'ferr', id, role: 'alert' });
    const ackErr = err('ack-err'), noteErr = err('note-err');
    const ack = e.overrun ? h('input', { type: 'checkbox', id: `ack-${e.id}`, 'aria-describedby': 'ack-err', onchange: () => { ackErr.textContent = ''; } }) as HTMLInputElement : null;
    const note = h('textarea', { id: 'rej-note', rows: 2, 'aria-describedby': 'note-err', oninput: () => { noteErr.textContent = ''; note.removeAttribute('aria-invalid'); } }) as HTMLTextAreaElement;
    let busy = false;
    const lock = (on: boolean) => { busy = on; for (const b of [approve, reject]) { b.disabled = on; b.setAttribute('aria-busy', String(on)); } };
    const act = (decision: 'approve' | 'reject') => async () => {
      if (busy) return;
      if (decision === 'reject' && !note.value.trim()) { noteErr.textContent = t('اكتب سبب الرفض أولًا.', 'Write the reason first.'); note.setAttribute('aria-invalid', 'true'); note.focus(); return; }
      if (app.isDemo) { toast(needsServer()); return; }
      if (decision === 'approve' && ack && !ack.checked) { ackErr.textContent = t('أكّد موافقتك على الفرق قبل الاعتماد.', 'Confirm the difference before approving.'); ack.focus(); return; }
      // قرار واحد في كل مرة: الزران يُقفلان حتى يرد الخادم، ويبقيان مقفلين بعد النجاح حتى تُحدَّث القائمة
      lock(true); out.replaceChildren();
      try {
        // الملاحظة سبب الرفض فقط: لا تُرسل مع الاعتماد حتى لو كُتبت قبله
        const r = await app.backend.decide(e.id, decision, { note: decision === 'reject' ? note.value.trim() : undefined, acknowledgeOverrun: decision === 'approve' ? ack?.checked : undefined, rev: e.rev });
        toast(r.status === 'APPROVED' ? t('تم الاعتماد.', 'Approved.') : t('تم الرفض.', 'Rejected.'), 'ok');
        app.invalidate();
        setTimeout(app.rerender, 600);
      } catch (err) {
        // تغيّر المصروف أو بُتّ فيه بعد عرضه: لم يُسجَّل القرار، فنعرض النسخة الحالية ليراجعها
        if (err instanceof ApiError && (err.status === 409 || err.code === 'CONFLICT')) {
          toast(t('تغيّر هذا المصروف بعد أن فتحته، ولم يُسجَّل قرارك. حُدّثت القائمة، راجعه من جديد.', 'This expense changed after you opened it, so your decision was not recorded. The list was refreshed; review it again.'), 'bad');
          app.invalidate(); app.rerender();
          return;
        }
        lock(false);
        const msg = err instanceof ApiError ? tl(err) : t('حدث خطأ.', 'Something went wrong.');
        if (out.isConnected) out.replaceChildren(h('p', { class: 'notice bad', role: 'alert' }, msg)); else toast(msg, 'bad');
      }
    };
    const approve = h('button', { type: 'button', class: 'btn primary', 'aria-disabled': app.isDemo ? 'true' : undefined, onclick: act('approve') }, t('اعتماد', 'Approve')) as HTMLButtonElement;
    const reject = h('button', { type: 'button', class: 'btn danger', 'aria-disabled': app.isDemo ? 'true' : undefined, onclick: act('reject') }, t('رفض', 'Reject')) as HTMLButtonElement;
    const diff = e.overrun && e.estimate != null ? e.total - e.estimate : null;
    const row = (label: string, value: Child) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
    detail.replaceChildren(h('article', { class: 'panel-x ap-card' },
      h('header', { class: 'ap-head' },
        h('div', {}, h('h2', {}, tl(e.category)), h('p', { dir: 'auto' }, e.description)),
        h('div', { class: 'ap-amount' }, h('b', {}, h('bdi', { dir: 'ltr' }, money(e.total)), h('small', {}, cur())),
          h('small', {}, t(`منها ضريبة ${money(e.vat)}`, `incl. VAT ${money(e.vat)}`)))),
      diff != null ? h('div', { class: 'overrun-box' }, h('b', {}, t('الفاتورة أعلى من التقدير المعتمد', 'Invoice is above the approved estimate')),
        h('dl', {}, ...([[t('التقدير', 'Estimate'), money(e.estimate!)], [t('الفاتورة', 'Invoice'), money(e.total)], [t('الفرق', 'Difference'), '+' + money(diff)]] as const).map(([k, x]) => h('div', {}, h('dt', {}, k), h('dd', {}, h('bdi', { dir: 'ltr' }, x)))))) : null,
      h('dl', { class: 'fields' },
        row(t('السيارة', 'Vehicle'), e.vehicle ? h('a', { class: 'link', href: vehicleHref(app, e.vehicle) }, t(`السيارة ${e.vehicle}`, `Vehicle ${e.vehicle}`)) : t('مشترك موزّع', 'Shared, allocated')),
        row(t('فترة الخدمة', 'Service period'), `${day(e.serviceStart)}${e.serviceEnd !== e.serviceStart ? ' – ' + day(e.serviceEnd) : ''}`),
        row(t('المستند', 'Document'), e.hasDocument ? [t('مرفق', 'Attached'), e.docDate ? ` · ${day(e.docDate)}` : ''] : [t('بلا مستند', 'No document'), e.docException ? h('small', {}, e.docException) : null]),
        row(t('المصدر', 'Source'), sourceLabel(e.source)),
        e.createdBy ? row(t('سجّله', 'Recorded by'), [h('bdi', {}, e.createdBy), e.createdAt ? h('small', {}, dateTime(e.createdAt)) : null]) : null),
      h('div', { class: 'decide' },
        ack ? h('div', {}, h('label', { class: 'check', for: `ack-${e.id}` }, ack, h('span', {}, t('أوافق على الفرق فوق التقدير', 'I approve the amount over the estimate'))), ackErr) : null,
        h('div', { class: 'fld' }, h('label', { class: 'lbl', for: 'rej-note' }, t('سبب الرفض', 'Rejection reason'), ' ', h('small', {}, t('مطلوب عند الرفض فقط', 'only needed to reject'))), note, noteErr),
        h('div', { class: 'decide-row' }, approve, reject),
        app.isDemo ? h('p', { class: 'demo-note' }, icon('Lock', { size: 15 }), t('للعرض فقط في هذه النسخة؛ القرار يحتاج النسخة المتصلة.', 'View only in this version; deciding needs the connected version.')) : null,
        out)));
    if (scroll && matchMedia('(max-width: 1099px)').matches) detail.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }
  drawChips(); drawList(); drawDetail();

  const o = a.otherPending, other = o.estimates + o.settlements;
  return h('div', { class: 'ap' },
      h('section', { class: 'panel-x ap-side', 'aria-labelledby': 'ap-t' },
        h('div', { class: 'px-h' }, h('h2', { id: 'ap-t' }, t('بانتظار قرارك', 'Awaiting your decision')),
          h('span', { class: 'px-sub', 'data-testid': 'ap-sum' }, truncated ? t(`${money(shownSum)} ${cur()} لأقدم ${num(a.expenses.length)} فقط`, `${money(shownSum)} ${cur()} for the oldest ${num(a.expenses.length)} only`) : t(`${money(shownSum)} ${cur()}، كل الفترات`, `${money(shownSum)} ${cur()}, all periods`))),
        truncated ? h('p', { class: 'px-note ap-more', role: 'note', 'data-testid': 'ap-truncated' }, icon('Info', { size: 15 }), t(`يظهر هنا أقدم ${num(a.expenses.length)} من أصل ${num(totalCount)} بانتظار الاعتماد. الباقي يظهر بعد البتّ في هذه، والمجموع أعلاه لا يشمله.`, `Showing the oldest ${num(a.expenses.length)} of ${num(totalCount)} pending expenses. The rest appear as you decide these, and the amount above does not include them.`)) : null,
        chips, list,
        other ? h('p', { class: 'px-note foot' }, t(`وأيضًا ${[o.estimates ? countAr(o.estimates, 'تقدير إصلاح واحد', 'تقديرا إصلاح', 'تقديرات إصلاح', 'تقدير إصلاح') : '', o.settlements ? countAr(o.settlements, 'تسوية واحدة', 'تسويتان', 'تسويات', 'تسوية') : ''].filter(Boolean).join(' و')} في المنصة الكاملة.`,
          `Also ${[o.estimates ? countEn(o.estimates, 'repair estimate', 'repair estimates') : '', o.settlements ? countEn(o.settlements, 'settlement', 'settlements') : ''].filter(Boolean).join(' and ')} in the full platform.`)) : null),
      detail);
}

function sourceLabel(s: string) {
  return ({ MANUAL: t('إدخال يدوي', 'Manual entry'), CONTRACT: t('من العقد', 'From contract'), FUEL_PROVIDER: t('مزوّد الوقود', 'Fuel provider'), ISSUE: t('من بلاغ', 'From an issue') } as Record<string, string>)[s] ?? s;
}
function vehicleHref(app: App, code: string) {
  const v = app.dash?.vehicles.find((x) => x.code === code);
  return v ? `#/vehicles/${v.id}` : '#/vehicles';
}
