import type { Accident, AccidentRow, DocStatus, DocVersion, DriverHome, FileRef, Integrations, Paged, DocRow, VehicleDocs, VehicleView } from '../api.js';
import { ApiError } from '../api.js';
import { h, icon, type Child } from '../dom.js';
import { cur, dateTime, day, dayOf, daysAgo, daysLeft, money, normDigits, num, t, tl } from '../i18n.js';
import { accidentStatus, custodyLabel, docStatus, docType, expenseStatus, providerLabel } from '../labels.js';
import { filesProblem, limitsText } from '../limits.js';
import { can, needsServer, shell, toast, type App } from '../shell.js';
import { empty } from './common.js';

/* الحوادث والوثائق والربط. في العرض للقراءة فقط، وفي وضع API كل صلاحية يقررها الخادم. */

const badge = (label: string, tone: string) => h('span', { class: `state tn-${tone}` }, h('i', { class: 'dot', 'aria-hidden': 'true' }), label);
const accTone: Record<string, string> = { NEW: 'hot', REVIEW: 'warn', FOLLOW_UP: 'warn', CLOSED: 'ok' };
const docTone: Record<DocStatus, string> = { EXPIRED: 'bad', EXPIRING: 'warn', MISSING: 'info', NO_EXPIRY: 'info', VALID: 'ok' };
const expTone: Record<string, string> = { PENDING: 'warn', APPROVED: 'ok', REJECTED: 'bad' };
const row = (label: string, value: Child) => h('div', {}, h('dt', {}, label), h('dd', {}, value));
const errText = (e: unknown) => (e instanceof ApiError ? tl(e) : t('حدث خطأ غير متوقع.', 'Unexpected error.'));

/** يغيّر معاملات الرابط ويعيد الرسم من المصدر (التصفية والصفحات تتم في الخادم) */
function setQ(app: App, path: string, patch: Record<string, string | null>) {
  const q = new URLSearchParams(app.query);
  if (!('page' in patch)) q.delete('page');
  for (const [k, v] of Object.entries(patch)) if (v) q.set(k, v); else q.delete(k);
  app.go(path + (q.toString() ? `?${q}` : ''));
}
function filters(app: App, path: string, label: string, items: { v: string | null; label: string; n: number }[]) {
  const on = app.query.get('status');
  return h('div', { class: 'filters', role: 'group', 'aria-label': label }, items.map((i) => h('button', { type: 'button', class: 'flt', 'aria-pressed': on === i.v ? 'true' : 'false', onclick: () => setQ(app, path, { status: i.v }) }, i.label, h('b', {}, num(i.n)))));
}
function search(app: App, path: string, ph: string) {
  const input = h('input', { type: 'search', name: 'q', value: app.query.get('q') ?? '', placeholder: ph, 'aria-label': ph }) as HTMLInputElement;
  return h('form', { class: 'f-tools', role: 'search', onsubmit: (e: Event) => { e.preventDefault(); setQ(app, path, { q: normDigits(input.value).trim() || null }); } }, h('label', { class: 'f-search' }, icon('Search', { size: 17 }), input));
}
function pager(app: App, path: string, p: Paged<unknown>) {
  if (p.pages <= 1) return null;
  const go = (n: number) => () => setQ(app, path, { page: String(n) });
  return h('nav', { class: 'pager', 'aria-label': t('الصفحات', 'Pages') },
    h('button', { type: 'button', class: 'btn sm', disabled: p.page <= 1, onclick: go(p.page - 1) }, t('السابق', 'Previous')),
    h('span', {}, t(`صفحة ${num(p.page)} من ${num(p.pages)}`, `Page ${num(p.page)} of ${num(p.pages)}`)),
    h('button', { type: 'button', class: 'btn sm', disabled: p.page >= p.pages, onclick: go(p.page + 1) }, t('التالي', 'Next')));
}
/** الملف يُطلب برمز الدخول ثم يُفتح من الذاكرة. لا يوجد رابط عام للملف. */
function files(app: App, list: FileRef[]) {
  if (!list.length) return h('span', { class: 'muted' }, t('لا ملفات', 'No files'));
  return h('ul', { class: 'files' }, list.map((f) => h('li', {}, h('button', { type: 'button', class: 'link', onclick: async () => {
    if (app.isDemo) return toast(needsServer());
    try {
      const url = URL.createObjectURL(await app.backend.file(f.id));
      const a = h('a', { href: url, download: f.name }) as HTMLAnchorElement; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) { toast(errText(e), 'bad'); }
  } }, h('bdi', {}, f.name)), ' ', h('small', { dir: 'ltr' }, h('bdi', { dir: 'ltr' }, `${num(Math.max(1, Math.round(f.size / 1024)))} KB`)))));
}
/** زر إرسال يمنع الضغط المزدوج ويعرض خطأ الخادم عند النموذج نفسه. بعد النجاح يبقى مقفلًا: الصفحة تُحمَّل من جديد، وضغطة أخرى تكرر الحفظ. */
async function send(form: HTMLElement, err: HTMLElement, fn: () => Promise<void>) {
  const btn = form.querySelector('button[type=submit]') as HTMLButtonElement;
  if (btn.disabled) return;
  btn.disabled = true; err.textContent = '';
  try { await fn(); } catch (e) { err.textContent = errText(e); btn.disabled = false; }
}

/* ---------- الحوادث ---------- */
export function accidentRows(items: AccidentRow[], withCar = true) {
  return h('ul', { class: 'fo-list ac' }, items.map((a) => h('li', {},
    h('div', { class: 'fo-main' }, h('a', { class: 'iss-car', href: `#/accidents/${a.id}` }, t('حادث ', 'Accident '), h('bdi', {}, `#${a.number}`), withCar ? t(` · السيارة ${a.vehicle.code}`, ` · Vehicle ${a.vehicle.code}`) : null),
      h('p', {}, h('bdi', {}, a.place)), h('small', {}, a.driver ? h('bdi', {}, a.driver) : t('لا عهدة موثقة', 'No documented custody'))),
    h('div', { class: 'fo-side' }, badge(accidentStatus(a.status), accTone[a.status]), h('small', {}, dateTime(a.occurredAt))),
    a.cost ? h('div', { class: 'fo-amt' }, h('b', { dir: 'ltr' }, money(a.cost.approved)), h('small', {}, a.cost.pending ? t(`${money(a.cost.pending)} بانتظار الاعتماد`, `${money(a.cost.pending)} pending`) : t('معتمد', 'approved'))) : null)));
}
export function accidentsPage(app: App, p: Paged<AccidentRow> & { counts: Record<string, number> }) {
  const all = Object.values(p.counts).reduce((a, b) => a + b, 0);
  return shell(app, '#/accidents', { title: t('الحوادث', 'Accidents'), sub: t('سجل مستقل عن بلاغات الصيانة. الحادث لا يضيف تكلفة بنفسه.', 'Separate from maintenance issues. An accident adds no cost by itself.') },
    h('section', { class: 'panel-x lst', 'aria-label': t('الحوادث', 'Accidents') },
      filters(app, '#/accidents', t('تصفية حسب الحالة', 'Filter by status'), [{ v: null, label: t('الكل', 'All'), n: all }, ...Object.entries(p.counts).map(([v, n]) => ({ v, label: accidentStatus(v), n }))]),
      search(app, '#/accidents', t('رقم الحادث، السيارة، المكان أو المندوب', 'Accident no., vehicle, place or driver')),
      p.items.length ? accidentRows(p.items) : empty(t('لا حوادث تطابق التصفية.', 'No accidents match the filter.')), pager(app, '#/accidents', p)));
}

function eventLine(e: Accident['events'][number]): Child {
  switch (e.kind) {
    case 'CREATED': return t('سُجّل الحادث', 'Accident logged');
    case 'STATUS': return `${t('الحالة', 'Status')}: ${accidentStatus(e.to ?? '')}`;
    case 'ASSIGN': return [t('المتابعة: ', 'Follow-up: '), h('bdi', {}, e.to ?? t('بلا مسؤول', 'unassigned'))];
    case 'FILES': return t(`أُضيفت مرفقات (${e.to})`, `Files added (${e.to})`);
    case 'ISSUE': return [t('ارتبط بلاغ إصلاح ', 'Repair issue linked '), e.note ? h('bdi', {}, `#${e.note}`) : null];
    case 'EXPENSE': return t('سُجّل مصروف', 'Expense recorded');
    case 'UPDATE': return t('تعديل البيانات', 'Details edited');
    default: return t('ملاحظة', 'Note');
  }
}
const timeline = (a: Accident) => h('ol', { class: 'tl' }, a.events.map((e) => h('li', {}, h('b', {}, eventLine(e)), e.note && (e.kind === 'STATUS' || e.kind === 'NOTE') ? h('p', {}, h('bdi', {}, e.note)) : null, h('small', {}, e.by ? [h('bdi', {}, e.by), ' · '] : null, dateTime(e.at)))));

export function accidentPage(app: App, a: Accident) {
  const back = { href: '#/accidents', label: t('الحوادث', 'Accidents') };
  const err = h('p', { class: 'ferr', role: 'alert', id: 'ac-err' });
  const next = ['REVIEW', 'FOLLOW_UP', 'CLOSED'].filter((s) => s !== a.status);
  const order = ['NEW', 'REVIEW', 'FOLLOW_UP', 'CLOSED'], after = order[order.indexOf(a.status) + 1];
  const sel = h('select', { id: 'ac-st', name: 'status' }, next.map((s) => h('option', { value: s, selected: s === after }, accidentStatus(s)))) as HTMLSelectElement;
  const note = h('textarea', { id: 'ac-note', name: 'note', rows: 2, 'aria-describedby': 'ac-err', placeholder: a.status === 'CLOSED' ? t('سبب إعادة الفتح', 'Reason for reopening') : t('مطلوبة عند الإغلاق', 'Required to close') }) as HTMLTextAreaElement;
  return shell(app, '#/accidents', { title: t(`حادث #${a.number}`, `Accident #${a.number}`), back, head: badge(accidentStatus(a.status), accTone[a.status]) },
    h('div', { class: 'ov' },
      h('div', { class: 'ov-side' },
        h('section', { class: 'panel-x', 'aria-labelledby': 'ac-w' }, h('div', { class: 'px-h' }, h('h2', { id: 'ac-w' }, t('ماذا حدث', 'What happened'))),
          h('p', { class: 'px-text' }, a.description),
          h('dl', { class: 'fields' },
            row(t('السيارة', 'Vehicle'), h('a', { class: 'link', href: `#/vehicles/${a.vehicle.id}?tab=accidents` }, a.vehicle.code, ' ', h('bdi', {}, a.vehicle.plate))),
            row(t('الوقت', 'Time'), dateTime(a.occurredAt)), row(t('المكان', 'Place'), h('bdi', {}, a.place)),
            row(t('المندوب وقت الحادث', 'Driver at the time'), a.driver ? h('bdi', {}, a.driver) : t('لا عهدة موثقة', 'No documented custody')),
            row(t('المرجع الخارجي', 'External reference'), a.externalRef || a.externalBy ? [h('bdi', {}, a.externalRef ?? '—'), a.externalBy ? [' · ', h('bdi', {}, a.externalBy)] : null] : t('غير مسجّل', 'Not recorded')),
            row(t('المبلّغ', 'Reported by'), h('bdi', {}, a.reporter)),
            a.closeReason ? row(t('سبب الإغلاق', 'Closing reason'), h('bdi', {}, a.closeReason)) : null,
            row(t('الملفات', 'Files'), files(app, a.files)))),
        h('section', { class: 'panel-x', 'aria-labelledby': 'ac-l' }, h('div', { class: 'px-h' }, h('h2', { id: 'ac-l' }, t('سجل الإجراءات', 'Action log'))), timeline(a))),
      h('div', { class: 'ov-side' },
        can(app, 'accidents.manage') ? h('section', { class: 'panel-x', 'aria-labelledby': 'ac-s' }, h('div', { class: 'px-h' }, h('h2', { id: 'ac-s' }, t('تحديث الحالة', 'Update status'))),
          h('form', { class: 'fo-form', novalidate: true, onsubmit: (e: Event) => {
            e.preventDefault();
            if ((sel.value === 'CLOSED' || a.status === 'CLOSED') && note.value.trim().length < 3) { err.textContent = t('اكتب السبب في الملاحظة.', 'Write the reason in the note.'); note.focus(); return; }
            err.textContent = '';
            if (app.isDemo) return toast(needsServer());
            void send(e.target as HTMLElement, err, async () => { await app.backend.accidentStatus(a.id, sel.value, note.value); toast(t('حُدّثت الحالة.', 'Status updated.'), 'ok'); app.invalidate(); app.rerender(); });
          } }, h('div', { class: 'fld' }, h('label', { class: 'lbl', for: 'ac-st' }, t('الحالة الجديدة', 'New status')), sel), h('div', { class: 'fld' }, h('label', { class: 'lbl', for: 'ac-note' }, t('ملاحظة', 'Note')), note, err),
            h('button', { type: 'submit', class: 'btn primary' }, t('تحديث', 'Update')))) : null,
        h('section', { class: 'panel-x', 'aria-labelledby': 'ac-f' }, h('div', { class: 'px-h' }, h('h2', { id: 'ac-f' }, t('المتابعة والإصلاح', 'Follow-up and repair'))),
          h('dl', { class: 'fields' }, row(t('المسؤول', 'Assignee'), a.assignee ? h('bdi', {}, a.assignee) : t('غير مسند', 'Unassigned')),
            row(t('بلاغ الإصلاح', 'Repair issue'), a.issues.length ? a.issues.map((i) => h('div', {}, h('bdi', {}, `#${i.number}`), ' · ', tl(i.stage))) : t('لا يوجد', 'None')))),
        a.expenses ? h('section', { class: 'panel-x', 'aria-labelledby': 'ac-c' }, h('div', { class: 'px-h' }, h('h2', { id: 'ac-c' }, t('التكاليف المرتبطة', 'Linked costs')), h('b', { 'data-testid': 'accident-cost' }, h('bdi', { dir: 'ltr' }, money(a.cost?.approved ?? 0)), ' ', h('small', {}, cur()))),
          a.expenses.length ? h('ul', { class: 'fo-list' }, a.expenses.map((e) => h('li', {}, h('div', { class: 'fo-main' }, h('b', {}, tl(e.category)), h('small', {}, e.issue ? t(`من بلاغ الإصلاح #${e.issue}`, `From repair issue #${e.issue}`) : t('على الحادث مباشرة', 'On the accident'))), h('div', { class: 'fo-side' }, badge(expenseStatus(e.status), expTone[e.status] ?? 'info')), h('div', { class: 'fo-amt' }, h('b', { dir: 'ltr' }, money(e.total)))))) : h('p', { class: 'px-empty' }, t('لا مصاريف مرتبطة.', 'No linked expenses.')),
          h('p', { class: 'px-note foot' }, t('المحسوب هو المعتمد من المالك فقط، ومرة واحدة في تكلفة السيارة.', 'Only owner-approved amounts count, once, in the vehicle cost.'))) : null)));
}

/* ---------- الوثائق ---------- */
function expiry(d: Pick<DocRow, 'expiryDate' | 'expiryCalendar' | 'expiryInput' | 'daysLeft'>): Child {
  if (!d.expiryDate) return h('span', { class: 'muted' }, t('غير مسجّل', 'Not recorded'));
  const n = d.daysLeft;
  return [day(d.expiryDate), d.expiryCalendar === 'HIJRI' ? h('small', {}, t(`أُدخل هجريًا ${d.expiryInput}`, `Entered as Hijri ${d.expiryInput}`)) : null,
    n === null ? null : h('small', {}, n === 0 ? t('تنتهي اليوم', 'Expires today') : n < 0 ? t(`انتهت قبل ${daysAgo(-n)}`, `Expired ${daysAgo(-n)} ago`) : daysLeft(n))];
}
const NOTE = () => t('الحالة من التاريخ المسجّل في المنصة، وليست تحققًا رسميًا. ورفع نسخة جديدة لا يجدد الوثيقة لدى الجهة.', 'Status comes from the date recorded here, not an official check. Uploading a new version does not renew the document with the issuer.');

export function documentsPage(app: App, p: Paged<DocRow> & { counts: Record<DocStatus, number> }) {
  const all = Object.values(p.counts).reduce((a, b) => a + b, 0);
  const type = h('select', { onchange: (e: Event) => setQ(app, '#/documents', { type: (e.target as HTMLSelectElement).value || null }) }, h('option', { value: '' }, t('كل الأنواع', 'All types')),
    ['OPERATION_CARD', 'INSURANCE', 'PERIODIC_INSPECTION', 'VEHICLE_LICENSE'].map((k) => h('option', { value: k, selected: app.query.get('type') === k }, docType(k))));
  const tools = search(app, '#/documents', t('رقم السيارة أو اللوحة', 'Vehicle number or plate'));
  tools.append(h('label', { class: 'sort' }, h('span', {}, t('النوع', 'Type')), type));
  return shell(app, '#/documents', { title: t('وثائق السيارات', 'Vehicle documents'), sub: NOTE() },
    h('section', { class: 'panel-x lst', 'aria-label': t('الوثائق', 'Documents') },
      filters(app, '#/documents', t('تصفية حسب الحالة', 'Filter by status'), [{ v: null, label: t('الكل', 'All'), n: all }, ...(['EXPIRED', 'EXPIRING', 'MISSING', 'NO_EXPIRY', 'VALID'] as DocStatus[]).map((v) => ({ v, label: docStatus(v), n: p.counts[v] ?? 0 }))]),
      tools,
      p.items.length ? h('ul', { class: 'fo-list dc' }, p.items.map((d) => h('li', {},
        h('div', { class: 'fo-main' }, h('a', { class: 'iss-car', href: `#/vehicles/${d.vehicleId}?tab=documents` }, t(`السيارة ${d.code}`, `Vehicle ${d.code}`)), h('p', {}, docType(d.type))),
        h('div', { class: 'fo-side' }, badge(docStatus(d.status), docTone[d.status])), h('div', { class: 'fo-exp' }, d.status === 'MISSING' ? '—' : expiry(d))))) : empty(t('لا وثائق تطابق التصفية.', 'No documents match the filter.')),
      pager(app, '#/documents', p)));
}

/** تبويب الوثائق في ملف السيارة: بطاقة لكل نوع، والنسخ السابقة محفوظة تحتها */
export function documentsTab(app: App, v: VehicleView, docs: VehicleDocs) {
  const info = (d: DocVersion) => h('dl', { class: 'fields' }, row(t('الانتهاء', 'Expiry'), expiry(d)), d.issueDate ? row(t('الإصدار', 'Issued'), day(d.issueDate)) : null, d.number ? row(t('الرقم', 'Number'), h('bdi', {}, d.number)) : null, d.issuer ? row(t('الجهة', 'Issuer'), h('bdi', {}, d.issuer)) : null, d.notes ? row(t('ملاحظات', 'Notes'), h('bdi', {}, d.notes)) : null,
    row(t('الملف', 'File'), files(app, d.files)), row(t('رفعها', 'Uploaded by'), [h('bdi', {}, d.uploader), ' · ', dayOf(d.uploadedAt)]));
  return h('div', { class: 'fo-tab' }, h('p', { class: 'fo-note' }, NOTE()), h('div', { class: 'fo-cards' }, docs.types.map(({ type, current, history }) => {
    const st = current?.status ?? 'MISSING';
    return h('section', { class: 'panel-x', 'data-doc': type }, h('div', { class: 'px-h' }, h('h2', {}, docType(type)), badge(docStatus(st), docTone[st])),
      current ? info(current) : h('p', { class: 'px-empty' }, t('لم تُرفع بعد.', 'Not uploaded yet.')),
      history.length ? h('details', { class: 'fo-more' }, h('summary', {}, t(`النسخ السابقة (${num(history.length)})`, `Previous versions (${num(history.length)})`)), history.map((d) => h('div', { class: 'fo-old' }, h('b', {}, t(`نسخة ${num(d.version)}`, `Version ${num(d.version)}`)), info(d)))) : null,
      can(app, 'documents.manage') ? h('details', { class: 'fo-more' }, h('summary', {}, current ? t('رفع نسخة جديدة', 'Upload new version') : t('رفع وثيقة', 'Upload document')), docForm(app, v.vehicle.id, type)) : null);
  })));
}
function docForm(app: App, vehicleId: number, type: string) {
  const id = (k: string) => `d-${type}-${k}`;
  const err = h('p', { class: 'ferr', role: 'alert', id: id('err') });
  const date = (k: 'expiry' | 'issue', label: string) => h('div', { class: 'fld' }, h('label', { class: 'lbl', for: id(k) }, label), h('div', { class: 'fo-date' }, h('input', { id: id(k), name: `${k}Date`, dir: 'ltr', placeholder: 'YYYY-MM-DD', maxlength: 10, autocomplete: 'off' }),
    h('select', { name: `${k}Calendar`, 'aria-label': `${label}: ${t('التقويم', 'calendar')}` }, h('option', { value: '' }, t('التقويم', 'Calendar')), h('option', { value: 'GREGORIAN' }, t('ميلادي', 'Gregorian')), h('option', { value: 'HIJRI' }, t('هجري', 'Hijri')))));
  const text = (k: string, label: string) => h('div', { class: 'fld' }, h('label', { class: 'lbl', for: id(k) }, label), h('input', { id: id(k), name: k, autocomplete: 'off' }));
  const file = h('input', { type: 'file', id: id('f'), name: 'files', accept: 'application/pdf,image/jpeg,image/png', multiple: true, 'aria-describedby': id('err') }) as HTMLInputElement;
  return h('form', { class: 'fo-form', novalidate: true, onsubmit: (e: Event) => {
    e.preventDefault();
    if (!file.files?.length) { err.textContent = t('اختر الملف أولًا.', 'Choose the file first.'); return; }
    err.textContent = filesProblem(file.files);
    if (err.textContent) return;
    if (app.isDemo) return toast(needsServer());
    const f = new FormData(e.target as HTMLFormElement);
    for (const k of ['expiryDate', 'issueDate']) f.set(k, normDigits(String(f.get(k) ?? '')).trim());
    f.set('vehicleId', String(vehicleId)); f.set('type', type);
    void send(e.target as HTMLElement, err, async () => { await app.backend.uploadDocument(f); toast(t('رُفعت الوثيقة.', 'Document uploaded.'), 'ok'); app.invalidate(); app.rerender(); });
  } }, h('div', { class: 'fld' }, h('label', { class: 'lbl', for: id('f') }, t('الملف', 'File')), file, h('small', {}, t('PDF أو JPG أو PNG. ', 'PDF, JPG or PNG. ') + limitsText())),
    date('expiry', t('تاريخ الانتهاء (إن وجد)', 'Expiry date (if any)')), date('issue', t('تاريخ الإصدار (إن وجد)', 'Issue date (if any)')), text('number', t('رقم الوثيقة (إن وجد)', 'Document no. (if any)')), text('issuer', t('الجهة المصدرة (إن وجدت)', 'Issuer (if any)')), err,
    h('button', { type: 'submit', class: 'btn primary' }, t('رفع', 'Upload')));
}

/* ---------- الربط ---------- */
export function integrationsPage(app: App, x: Integrations) {
  const st: Record<string, [string, string]> = { NOT_READY: [t('غير مربوط', 'Not connected'), 'info'], STOPPED: [t('موقوف', 'Stopped'), 'info'], FAILING: [t('متعثر', 'Failing'), 'bad'], OK: [t('يعمل', 'Working'), 'ok'], NEVER: [t('جاهز، لم يُزامن بعد', 'Ready, not synced yet'), 'warn'] };
  const live = x.providers.some((p) => !p.simulated && p.state !== 'NOT_READY');
  return shell(app, '#/integrations', { title: t('الربط مع المزوّدين', 'Provider integrations'), sub: t('الوقود والتتبّع. كل مصروف وقود ينتظر اعتماد المالك، والموقع لا يغيّر العهدة.', 'Fuel and tracking. Every fuel expense needs owner approval, and location never changes custody.') },
    live ? null : h('p', { class: 'fo-warn', role: 'note' }, h('b', {}, t('لا يوجد ربط فعلي حتى الآن.', 'No live integration yet.')), ' ', t('كل بطاقة توضّح ما ينقص.', 'Each card lists what is missing.')),
    h('div', { class: 'fo-cards' }, x.providers.map((p) => h('section', { class: 'panel-x', 'data-provider': p.provider },
      h('div', { class: 'px-h' }, h('h2', {}, providerLabel(p.provider)), badge(...st[p.state])),
      h('p', { class: 'px-text' }, p.kind === 'TRACKING' ? t('مواقع السيارات', 'Vehicle positions') : t('عمليات الوقود', 'Fuel transactions'), p.simulated ? t(' · محاكاة للعرض، بيانات مصطنعة', ' · Demo simulation, synthetic data') : ''),
      p.missing.length ? h('div', { class: 'px-text' }, h('b', {}, t('المطلوب للتفعيل', 'Needed to activate')), h('ul', { class: 'fo-need' }, p.missing.map((m) => h('li', {}, tl(m)))))
        : h('dl', { class: 'fields' }, row(t('آخر تحديث ناجح', 'Last successful update'), p.lastSuccessAt ? dateTime(p.lastSuccessAt) : t('لم يتم', 'Never')))))));
}

/* ---------- المندوب ---------- */
export function driverAccidentsPage(app: App, p: Paged<AccidentRow>, home: DriverHome) {
  return shell(app, '#/driver/accidents', { title: t('حوادثي', 'My accidents') }, h('div', { class: 'driver-wrap' },
    home.custody?.status === 'ACTIVE' ? h('a', { class: 'btn primary block d-act', href: '#/driver/accidents/new' }, icon('TriangleAlert', { size: 18 }), t('تسجيل حادث', 'Report an accident')) : null,
    h('section', { class: 'panel-x lst', 'aria-label': t('حوادثي', 'My accidents') }, p.items.length ? h('ul', { class: 'fo-list' }, p.items.map((a) => h('li', {},
      h('div', { class: 'fo-main' }, h('a', { class: 'iss-car', href: `#/driver/accidents/${a.id}` }, t('حادث ', 'Accident '), h('bdi', {}, `#${a.number}`)), h('p', {}, h('bdi', {}, a.place))),
      h('div', { class: 'fo-side' }, badge(accidentStatus(a.status), accTone[a.status]), h('small', {}, dayOf(a.occurredAt)))))) : empty(t('لم تسجّل أي حادث.', 'You have not reported any accident.')))));
}
export function driverAccidentPage(app: App, a: Accident) {
  return shell(app, '#/driver/accidents', { title: t(`حادث #${a.number}`, `Accident #${a.number}`), back: { href: '#/driver/accidents', label: t('حوادثي', 'My accidents') } }, h('div', { class: 'driver-wrap' },
    h('section', { class: 'panel-x' }, h('div', { class: 'px-h' }, h('h2', {}, t(`السيارة ${a.vehicle.code}`, `Vehicle ${a.vehicle.code}`)), badge(accidentStatus(a.status), accTone[a.status])), h('p', { class: 'px-text' }, a.description),
      h('dl', { class: 'fields' }, row(t('الوقت', 'Time'), dateTime(a.occurredAt)), row(t('المكان', 'Place'), h('bdi', {}, a.place)), row(t('الملفات', 'Files'), files(app, a.files)))),
    h('section', { class: 'panel-x' }, h('div', { class: 'px-h' }, h('h2', {}, t('المتابعة', 'Follow-up'))), timeline(a))));
}
/** randomUUID لا توجد إلا في سياق آمن (https أو localhost)؛ البديل عشوائية المصدر نفسه */
const uuid = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
export function driverAccidentNewPage(app: App, d: DriverHome) {
  const c = d.custody, back = { href: '#/driver/accidents', label: t('حوادثي', 'My accidents') };
  if (c?.status !== 'ACTIVE') return shell(app, '#/driver/accidents', { title: t('تسجيل حادث', 'Report an accident'), back }, h('section', { class: 'panel-x' }, empty(c ? t(`حالة العهدة: ${custodyLabel(c.status)}. التسجيل متاح لسيارة بعهدتك.`, `Custody: ${custodyLabel(c.status)}. You can report for a car in your custody.`) : t('لا توجد سيارة بعهدتك الآن.', 'No car in your custody right now.'), 'CarFront')));
  const err = h('p', { class: 'ferr', role: 'alert', id: 'na-err' });
  const now = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 16); // توقيت الرياض
  const key = uuid(); // يمنع تكرار الحادث عند إعادة الإرسال
  const fld = (id: string, label: string, ...el: Child[]) => h('div', { class: 'fld' }, h('label', { class: 'lbl', for: id }, label), el);
  const files = h('input', { id: 'na-f', type: 'file', name: 'files', accept: 'image/jpeg,image/png,image/webp,application/pdf', multiple: true, 'aria-describedby': 'na-err' }) as HTMLInputElement;
  return shell(app, '#/driver/accidents', { title: t('تسجيل حادث', 'Report an accident'), sub: t(`السيارة ${c.vehicle.code}`, `Vehicle ${c.vehicle.code}`), back }, h('div', { class: 'driver-wrap' },
    h('p', { class: 'fo-warn' }, t('سلامتك أولًا. هذا تسجيل داخلي للشركة، ولا يغني عن إبلاغ الجهات المختصة.', 'Your safety first. This is an internal company record and does not replace notifying the authorities.')),
    h('form', { class: 'panel-x report-form', novalidate: true, onsubmit: (e: Event) => {
      e.preventDefault();
      const f = new FormData(e.target as HTMLFormElement), v = (k: string) => String(f.get(k) ?? '').trim();
      if (!v('occurredAt') || !v('place') || v('description').length < 5) { err.textContent = t('اكتب الوقت والمكان ووصفًا قصيرًا.', 'Enter the time, place and a short description.'); return; }
      err.textContent = filesProblem(files.files);
      if (err.textContent) return;
      if (app.isDemo) return toast(needsServer());
      f.set('clientKey', key);
      void send(e.target as HTMLElement, err, async () => { const a = await app.backend.newAccident(f); toast(t('وصل الحادث للمسؤول.', 'Your report reached the manager.'), 'ok'); app.invalidate(); app.go(`#/driver/accidents/${a.id}`); });
    } },
      fld('na-at', t('متى حصل؟', 'When?'), h('input', { id: 'na-at', type: 'datetime-local', name: 'occurredAt', value: now, max: now })),
      fld('na-pl', t('أين؟', 'Where?'), h('input', { id: 'na-pl', name: 'place', maxlength: 300, autocomplete: 'off' })),
      fld('na-de', t('ماذا حدث؟', 'What happened?'), h('textarea', { id: 'na-de', name: 'description', rows: 3, maxlength: 2000 })),
      fld('na-f', t('صور أو مستندات (اختياري)', 'Photos or documents (optional)'), files, h('small', {}, limitsText())),
      h('label', { class: 'switch', for: 'na-u' }, h('input', { type: 'checkbox', id: 'na-u', name: 'unusable' }), h('span', { class: 'track', 'aria-hidden': 'true' }), h('span', {}, t('السيارة لا تصلح للاستخدام الآن', 'The car cannot be used right now'))),
      err, h('button', { type: 'submit', class: 'btn primary block' }, t('إرسال', 'Send')),
      app.isDemo ? h('p', { class: 'demo-note' }, icon('Lock', { size: 15 }), t('في هذه النسخة لا يُرسل الحادث؛ يحتاج النسخة المتصلة.', 'In this version nothing is sent; it needs the connected version.')) : null)));
}
