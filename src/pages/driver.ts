import type { DriverHome } from '../api.js';
import { h, icon } from '../dom.js';
import { dateTime, day, num, t, tl } from '../i18n.js';
import { custodyLabel, issueType } from '../labels.js';
import { carSide, needsServer, shell, toast, type App } from '../shell.js';

/** تطبيق المندوب: سيارته أولًا، إجراءات كبيرة، بلا أي تكاليف أو قوائم إدارة. */
export function driverHomePage(app: App, d: DriverHome) {
  const c = d.custody;
  const first = app.me.user.name.replace(/\(.*?\)/g, '').trim();
  const car = c ? h('section', { class: 'd-car', 'aria-labelledby': 'd-car-t' },
    h('div', { class: 'd-car-top' }, h('span', { id: 'd-car-t' }, t('سيارتي', 'My car')), h('span', { class: `tag st-${c.status.toLowerCase()}` }, h('i', { class: 'dot' }), custodyLabel(c.status))),
    h('div', { class: 'd-car-id' }, h('b', { class: 'd-num', 'data-testid': 'my-car' }, c.vehicle.code),
      h('div', {}, h('span', { class: 'plate-tag', dir: 'ltr' }, c.vehicle.plate), h('small', {}, `${c.vehicle.make} ${c.vehicle.model}`))),
    carSide({ cls: 'on-dark' }),
    d.odometer ? h('p', { class: 'd-odo' }, icon('Gauge', { size: 16 }), t('آخر قراءة ', 'Last reading '), h('b', {}, `${num(d.odometer.value)} ${t('كم', 'km')}`), h('span', {}, ` · ${dateTime(d.odometer.at)}`)) : null)
    : h('section', { class: 'd-car empty-car' }, h('p', {}, t('لا توجد سيارة بعهدتك الآن.', 'No car in your custody right now.')));

  const actions = h('div', { class: 'd-actions' },
    bigAction('Gauge', t('تحديث العداد', 'Update odometer'), () => document.getElementById('odo-in')?.focus()),
    bigAction('Wrench', t('رفع بلاغ', 'Report an issue'), () => app.go('#/driver/report'), true),
    bigAction('Undo2', t('طلب تسليم السيارة', 'Request return'), () => toast(needsServer())),
    bigAction('History', t('بلاغاتي', 'My reports'), () => app.go('#/driver/issues')));

  const odoIn = h('input', { id: 'odo-in', inputmode: 'numeric', autocomplete: 'off', placeholder: d.odometer ? `≥ ${d.odometer.value}` : '', dir: 'ltr' }) as HTMLInputElement;
  const odo = h('section', { class: 'panel d-panel', 'aria-labelledby': 'odo-t' },
    h('h2', { id: 'odo-t' }, t('تحديث العداد', 'Update odometer')),
    h('form', { class: 'odo-form', onsubmit: (e: Event) => {
      e.preventDefault();
      const n = Number(odoIn.value.replace(/[^\d]/g, ''));
      if (!n) { toast(t('اكتب قراءة العداد.', 'Enter the reading.'), 'bad'); return; }
      if (d.odometer && n < d.odometer.value) { toast(t(`القراءة أقل من آخر قراءة (${num(d.odometer.value)}).`, `Lower than the last reading (${num(d.odometer.value)}).`), 'bad'); return; }
      toast(needsServer());
    } },
      h('label', { class: 'sr-only', for: 'odo-in' }, t('قراءة العداد بالكيلومتر', 'Reading in km')), odoIn, h('span', { class: 'unit' }, t('كم', 'km')),
      h('button', { type: 'submit', class: 'btn dark' }, t('حفظ', 'Save'))));

  return shell(app, '#/driver', { title: t('سيارتي', 'My car'), sub: t(`أهلًا ${first}`, `Hi ${first}`) },
    h('div', { class: 'driver-wrap' }, car, actions, odo, issuesSummary(d, 3)));
}

function bigAction(ic: 'Gauge' | 'Wrench' | 'Undo2' | 'History', label: string, on: () => void, primary = false) {
  return h('button', { type: 'button', class: `d-act ${primary ? 'primary' : ''}`, onclick: on }, icon(ic, { size: 22 }), h('span', {}, label));
}

function issuesSummary(d: DriverHome, limit?: number) {
  const list = d.issues ?? [];
  const shown = limit ? list.slice(0, limit) : list;
  return h('section', { class: 'panel d-panel', 'aria-labelledby': 'my-iss' },
    h('div', { class: 'panel-head' }, h('h2', { id: 'my-iss' }, t('بلاغاتي', 'My reports')), h('span', { class: 'count-pill' }, t(`${num(d.openIssues)} مفتوح`, `${num(d.openIssues)} open`))),
    shown.length ? h('ul', { class: 'd-issues' }, shown.map((i) => h('li', { class: `k-${i.stage.kind.toLowerCase()}` },
      h('div', {}, h('b', {}, issueType(i.type), h('span', { class: 'muted', dir: 'ltr' }, ` #${i.number}`)), h('span', { dir: 'auto' }, i.description)),
      h('div', { class: 'd-iss-end' }, h('span', { class: 'iss-stage' }, h('i', { class: 'dot' }), tl(i.stage)), h('small', { class: 'muted' }, day(i.createdAt))))))
      : h('p', { class: 'muted' }, t('لا بلاغات.', 'No reports.')),
    limit && list.length > limit ? h('a', { href: '#/driver/issues', class: 'link-more' }, t('كل بلاغاتي', 'All my reports')) : null);
}

export function driverIssuesPage(app: App, d: DriverHome) {
  return shell(app, '#/driver/issues', { title: t('بلاغاتي', 'My reports') }, h('div', { class: 'driver-wrap' }, issuesSummary(d)));
}

/** نموذج بلاغ قصير: نوع، وصف، هل تصلح للاستخدام، صور. */
export function driverReportPage(app: App, d: DriverHome) {
  const types = ['BREAKDOWN', 'TIRES', 'ACCIDENT', 'DAMAGE', 'PERIODIC', 'OTHER'];
  let type = 'BREAKDOWN';
  const typeRow = h('div', { class: 'type-grid', role: 'radiogroup', 'aria-label': t('نوع البلاغ', 'Report type') });
  const drawTypes = () => typeRow.replaceChildren(...types.map((x) => h('button', { type: 'button', role: 'radio', 'aria-checked': x === type ? 'true' : 'false', class: 'type-opt', onclick: () => { type = x; drawTypes(); } }, issueType(x))));
  drawTypes();
  const desc = h('textarea', { id: 'iss-desc', rows: 3, required: true, placeholder: t('ماذا حدث؟ جملة أو جملتان تكفي.', 'What happened? One or two sentences.') }) as HTMLTextAreaElement;
  const thumbs = h('div', { class: 'thumbs' });
  const files = h('input', { type: 'file', id: 'iss-photos', accept: 'image/*', capture: 'environment', multiple: true, class: 'sr-only',
    onchange: () => {
      thumbs.replaceChildren(...[...(files.files ?? [])].slice(0, 6).map((f) => {
        const img = h('img', { alt: f.name }) as HTMLImageElement;
        img.src = URL.createObjectURL(f);
        return h('figure', {}, img);
      }));
    } }) as HTMLInputElement;
  const unusable = h('input', { type: 'checkbox', id: 'iss-unusable' }) as HTMLInputElement;
  const car = d.custody?.vehicle;
  return shell(app, '#/driver/report', { title: t('بلاغ جديد', 'New report'), sub: car ? t(`السيارة ${car.code}`, `Vehicle ${car.code}`) : undefined },
    h('div', { class: 'driver-wrap' },
      h('form', { class: 'panel d-panel report-form', onsubmit: (e: Event) => {
        e.preventDefault();
        if (!desc.value.trim()) { desc.focus(); toast(t('اكتب وصفًا قصيرًا.', 'Add a short description.'), 'bad'); return; }
        toast(needsServer());
      } },
        h('fieldset', {}, h('legend', {}, t('النوع', 'Type')), typeRow),
        h('label', { class: 'field', for: 'iss-desc' }, h('span', {}, t('الوصف', 'Description')), desc),
        h('div', { class: 'field' }, h('span', {}, t('الصور', 'Photos')),
          h('label', { class: 'drop', for: 'iss-photos' }, icon('Camera', { size: 26 }), h('b', {}, t('التقط صورة أو اختر من الجهاز', 'Take a photo or choose one')), h('small', {}, t('حتى 6 صور', 'Up to 6 photos'))),
          files, thumbs),
        h('label', { class: 'switch', for: 'iss-unusable' }, unusable, h('span', { class: 'track', 'aria-hidden': 'true' }), h('span', {}, t('السيارة لا تصلح للاستخدام الآن', 'The car cannot be used right now'))),
        h('button', { type: 'submit', class: 'btn primary block' }, t('إرسال البلاغ', 'Send report')),
        app.isDemo ? h('p', { class: 'demo-note' }, icon('Lock', { size: 14 }), t('في هذه النسخة لا يُرسل البلاغ؛ يحتاج النسخة المتصلة.', 'In this version the report is not sent; it needs the connected version.')) : null)));
}
