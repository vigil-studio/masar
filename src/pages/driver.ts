import type { DriverHome } from '../api.js';
import { h, icon } from '../dom.js';
import { dateTime, day, num, t, tl } from '../i18n.js';
import { custodyLabel, issueType } from '../labels.js';
import { can, needsServer, shell, toast, type App } from '../shell.js';

/** خطأ يظهر تحت الحقل نفسه، ويُربط به لقارئ الشاشة. */
function fieldError(id: string, input: HTMLElement) {
  const el = h('p', { class: 'ferr', id, role: 'alert' });
  input.setAttribute('aria-describedby', id);
  const set = (msg: string) => { el.textContent = msg; if (msg) { input.setAttribute('aria-invalid', 'true'); input.focus(); } else input.removeAttribute('aria-invalid'); };
  input.addEventListener('input', () => set(''));
  return { el, set };
}

/** تطبيق المندوب: سيارته، ثم الإجراء الأساسي، ثم العداد. بلا تكاليف ولا قوائم إدارة. */
export function driverHomePage(app: App, d: DriverHome) {
  const c = d.custody;
  const first = app.me.user.name.replace(/\(.*?\)/g, '').trim();
  const car = c ? h('section', { class: `panel-x d-car cs-${c.status.toLowerCase()}`, 'aria-labelledby': 'd-car-t' },
    h('div', { class: 'd-car-top' }, h('h2', { id: 'd-car-t' }, t('السيارة ', 'Vehicle '), h('span', { class: 'd-num', 'data-testid': 'my-car' }, c.vehicle.code)),
      h('span', { class: 'd-st' }, h('i', { class: 'dot', 'aria-hidden': 'true' }), custodyLabel(c.status))),
    h('p', { class: 'd-sub' }, h('bdi', {}, `${c.vehicle.make} ${c.vehicle.model}`), ' · ', h('bdi', { class: 'vh-plate' }, c.vehicle.plate)),
    h('button', { type: 'button', class: 'btn primary block d-act primary', onclick: () => app.go('#/driver/report') }, icon('Wrench', { size: 18 }), t('رفع بلاغ', 'Report an issue')),
    can(app, 'driver.accidents') && c.status === 'ACTIVE' ? h('a', { class: 'btn block d-act2', href: '#/driver/accidents/new' }, icon('TriangleAlert', { size: 18 }), t('تسجيل حادث', 'Report an accident')) : null)
    : h('section', { class: 'panel-x' }, h('div', { class: 'empty' }, h('p', {}, t('لا توجد سيارة بعهدتك الآن.', 'No car in your custody right now.'))));

  const odoIn = h('input', { id: 'odo-in', inputmode: 'numeric', autocomplete: 'off', dir: 'ltr' }) as HTMLInputElement;
  const err = fieldError('odo-err', odoIn);
  const odo = c ? h('section', { class: 'panel-x', 'aria-labelledby': 'odo-t' },
    h('div', { class: 'px-h' }, h('h2', { id: 'odo-t' }, t('العداد', 'Odometer'))),
    h('form', { class: 'odo-form', novalidate: true, onsubmit: (e: Event) => {
      e.preventDefault();
      const n = Number(odoIn.value.replace(/[^\d]/g, ''));
      if (!n) return err.set(t('اكتب قراءة العداد بالأرقام.', 'Enter the odometer reading.'));
      if (d.odometer && n < d.odometer.value) return err.set(t(`القراءة أقل من آخر قراءة (${num(d.odometer.value)}).`, `Lower than the last reading (${num(d.odometer.value)}).`));
      err.set(''); toast(needsServer());
    } },
      d.odometer ? h('p', { class: 'd-last' }, t('آخر قراءة ', 'Last reading '), h('b', {}, `${num(d.odometer.value)} ${t('كم', 'km')}`), ` · ${dateTime(d.odometer.at)}`) : null,
      h('label', { for: 'odo-in' }, t('القراءة الجديدة (كم)', 'New reading (km)')),
      h('div', { class: 'odo-row' }, odoIn, h('button', { type: 'submit', class: 'btn' }, t('حفظ', 'Save'))), err.el)) : null;

  const ret = c?.status === 'ACTIVE' ? h('section', { class: 'panel-x d-ret' },
    h('div', {}, h('b', {}, t('تسليم السيارة', 'Return the car')), h('small', {}, t('يصل الطلب لمسؤول التشغيل ليستلمها منك.', 'Operations gets the request and takes it back.'))),
    h('button', { type: 'button', class: 'btn', onclick: () => toast(needsServer()) }, t('طلب تسليم', 'Request return'))) : null;

  return shell(app, '#/driver', { title: t('سيارتي', 'My car'), sub: t(`أهلًا ${first}`, `Hi ${first}`) },
    h('div', { class: 'driver-wrap' }, car, odo, ret, issuesSummary(d, 3)));
}

function issuesSummary(d: DriverHome, limit?: number) {
  const list = d.issues ?? [];
  const shown = limit ? list.slice(0, limit) : list;
  return h('section', { class: 'panel-x', 'aria-labelledby': 'my-iss' },
    h('div', { class: 'px-h' }, h('h2', { id: 'my-iss' }, limit ? t('بلاغاتي', 'My reports') : t('كل البلاغات', 'All reports')), h('span', { class: 'px-sub' }, d.openIssues ? t(`${num(d.openIssues)} مفتوح`, `${num(d.openIssues)} open`) : t('لا يوجد مفتوح', 'None open'))),
    shown.length ? h('ul', { class: 'ov-iss' }, shown.map((i) => h('li', { class: `k-${i.stage.kind.toLowerCase()}` },
      h('b', {}, issueType(i.type), ' ', h('bdi', { class: 'muted' }, `#${i.number}`)), h('p', {}, i.description),
      h('small', {}, h('i', { class: 'dot', 'aria-hidden': 'true' }), tl(i.stage), ' · ', day(i.createdAt)))))
      : h('p', { class: 'px-empty' }, t('لم ترفع أي بلاغ.', 'You have not reported anything.')),
    limit && list.length > limit ? h('p', { class: 'px-note foot' }, h('a', { href: '#/driver/issues', class: 'link' }, t('كل بلاغاتي', 'All my reports'))) : null);
}

export function driverIssuesPage(app: App, d: DriverHome) {
  return shell(app, '#/driver/issues', { title: t('بلاغاتي', 'My reports') }, h('div', { class: 'driver-wrap' }, issuesSummary(d)));
}

/** نموذج بلاغ قصير: نوع، وصف، صور، هل تصلح للاستخدام. */
export function driverReportPage(app: App, d: DriverHome) {
  const types = ['BREAKDOWN', 'TIRES', 'DAMAGE', 'PERIODIC', 'OTHER'];
  let type = 'BREAKDOWN';
  const typeRow = h('div', { class: 'type-grid', role: 'radiogroup', 'aria-labelledby': 'ty-l' });
  const drawTypes = (focus = false) => {
    typeRow.replaceChildren(...types.map((x, i) => h('button', { type: 'button', role: 'radio', 'aria-checked': x === type ? 'true' : 'false', tabindex: x === type ? '0' : '-1', class: 'type-opt',
      onclick: () => { type = x; drawTypes(true); },
      onkeydown: (e: Event) => {
        const k = (e as KeyboardEvent).key; const fwd = document.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight', back = document.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
        const step = k === fwd || k === 'ArrowDown' ? 1 : k === back || k === 'ArrowUp' ? -1 : 0;
        if (step) { e.preventDefault(); type = types[(i + step + types.length) % types.length]; drawTypes(true); }
      } }, issueType(x))));
    if (focus) (typeRow.querySelector('[aria-checked=true]') as HTMLElement)?.focus();
  };
  drawTypes();
  const desc = h('textarea', { id: 'iss-desc', rows: 3, placeholder: t('مثال: صوت احتكاك عند الفرملة', 'Example: grinding noise when braking') }) as HTMLTextAreaElement;
  const err = fieldError('desc-err', desc);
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
      h('form', { class: 'panel-x report-form', novalidate: true, onsubmit: (e: Event) => {
        e.preventDefault();
        if (!desc.value.trim()) return err.set(t('اكتب وصفًا قصيرًا للمشكلة.', 'Describe the problem briefly.'));
        toast(needsServer());
      } },
        h('div', { class: 'fld' }, h('span', { id: 'ty-l', class: 'lbl' }, t('نوع المشكلة', 'Type of problem')), typeRow),
        h('div', { class: 'fld' }, h('label', { class: 'lbl', for: 'iss-desc' }, t('ماذا حدث؟', 'What happened?')), desc, err.el),
        h('div', { class: 'fld' }, h('span', { class: 'lbl' }, t('صور (اختياري)', 'Photos (optional)')),
          files, h('label', { class: 'drop', for: 'iss-photos' }, icon('Camera', { size: 20 }), h('span', {}, t('التقط صورة أو اختر من الجهاز', 'Take a photo or choose one'), h('small', {}, t('حتى 6 صور', 'Up to 6 photos')))), thumbs),
        h('label', { class: 'switch', for: 'iss-unusable' }, unusable, h('span', { class: 'track', 'aria-hidden': 'true' }), h('span', {}, t('السيارة لا تصلح للاستخدام الآن', 'The car cannot be used right now'))),
        h('button', { type: 'submit', class: 'btn primary block' }, t('إرسال البلاغ', 'Send report')),
        app.isDemo ? h('p', { class: 'demo-note' }, icon('Lock', { size: 15 }), t('في هذه النسخة لا يُرسل البلاغ؛ يحتاج النسخة المتصلة.', 'In this version the report is not sent; it needs the connected version.')) : null)));
}
