import { ApiError, type Backend, type Dashboard, type VehicleView } from '../api.js';
import { h, icon } from '../dom.js';
import { getLang, money, num, period as fmtPeriod, setLang, t, tl } from '../i18n.js';
import { fleetState, stateLabel, type FleetState } from '../labels.js';
import { brand, carSide, demoTag } from '../shell.js';

type Opts = { backend: Backend; isDemo: boolean; onIn: () => void; rerender: () => void };

export function loginPage(o: Opts) {
  const msg = h('div', { 'aria-live': 'polite' });
  const fail = (e: unknown) => msg.replaceChildren(h('p', { class: 'notice bad', role: 'alert' }, e instanceof ApiError ? tl(e) : t('حدث خطأ غير متوقع.', 'Unexpected error.')));

  let choose: HTMLElement;
  if (o.isDemo) {
    const pick = (role: 'owner' | 'ops' | 'driver') => async (e: Event) => {
      const b = e.currentTarget as HTMLButtonElement; b.setAttribute('aria-busy', 'true');
      try { await o.backend.loginDemo!(role); o.onIn(); } catch (err) { fail(err); } finally { b.removeAttribute('aria-busy'); }
    };
    const role = (r: 'owner' | 'ops' | 'driver', ic: 'Building2' | 'LayoutDashboard' | 'Smartphone', ar: string, en: string, dar: string, den: string) =>
      h('button', { type: 'button', class: 'role', onclick: pick(r) },
        h('span', { class: 'role-ic' }, icon(ic, { size: 20 })),
        h('span', { class: 'role-txt' }, h('b', {}, t(ar, en)), h('small', {}, t(dar, den))),
        icon('ArrowRight', { cls: 'flip role-go', size: 18 }));
    choose = h('div', { class: 'choose' },
      h('h2', {}, t('ادخل العرض بدور', 'Enter the demo as')),
      h('div', { class: 'roles', role: 'group', 'aria-label': t('اختر الدور', 'Pick a role') },
        role('owner', 'Building2', 'المالك', 'Owner', 'التكلفة والاعتمادات', 'Costs and approvals'),
        role('ops', 'LayoutDashboard', 'مسؤول التشغيل', 'Operations', 'الأسطول والعهد', 'Fleet and custody'),
        role('driver', 'Smartphone', 'المندوب', 'Driver', 'سيارته من الجوال', 'Their car, on mobile')),
      msg);
  } else {
    const phone = h('input', { id: 'in-phone', name: 'phone', inputmode: 'numeric', autocomplete: 'username', required: true, placeholder: '05XXXXXXXX', dir: 'ltr' }) as HTMLInputElement;
    const pw = h('input', { id: 'in-pw', name: 'password', type: 'password', autocomplete: 'current-password', required: true, dir: 'ltr' }) as HTMLInputElement;
    const btn = h('button', { class: 'btn primary block', type: 'submit' }, t('دخول', 'Sign in')) as HTMLButtonElement;
    choose = h('form', { class: 'choose', onsubmit: async (e: Event) => {
      e.preventDefault(); btn.disabled = true; msg.replaceChildren();
      try { await o.backend.login!(phone.value, pw.value); pw.value = ''; o.onIn(); } catch (err) { fail(err); } finally { btn.disabled = false; }
    } },
      h('h2', {}, t('تسجيل الدخول', 'Sign in')),
      h('label', { class: 'field', for: 'in-phone' }, h('span', {}, t('رقم الجوال', 'Mobile number')), phone),
      h('label', { class: 'field', for: 'in-pw' }, h('span', {}, t('كلمة المرور', 'Password')), pw),
      btn, msg);
  }

  const preview = h('div', { class: 'preview', 'aria-hidden': 'true' });
  if (o.isDemo && o.backend.preview) o.backend.preview().then(({ dash, car }) => { if (dash) preview.replaceChildren(miniPreview(dash, car)); }).catch(() => {});

  return h('div', { class: 'login' },
    h('section', { class: 'login-main' },
      h('div', { class: 'login-top' }, brand(true),
        h('div', { class: 'login-tools' }, o.isDemo ? demoTag() : null,
          h('button', { type: 'button', class: 'tb-btn on-dark', onclick: () => { setLang(getLang() === 'ar' ? 'en' : 'ar'); o.rerender(); } }, icon('Languages'), h('span', {}, getLang() === 'ar' ? 'EN' : 'ع')))),
      h('div', { class: 'login-copy' },
        h('h1', {}, t('كم تكلّفك كل سيارة، لكل طلب.', 'What each car costs you, per order.')),
        h('p', {}, t('العهدة والحالة والمصاريف المعتمدة لأسطول التوصيل، في مكان واحد.', 'Custody, status and approved costs for your delivery fleet, in one place.'))),
      choose),
    h('section', { class: 'login-art' }, preview));
}

/** معاينة مصغّرة حقيقية من بيانات العرض: توزيع الأسطول + معادلة سيارة واحدة */
function miniPreview(d: Dashboard, car: VehicleView | null) {
  const states: FleetState[] = ['working', 'available', 'reserved', 'stopped'];
  const count = (s: FleetState) => d.vehicles.filter((v) => fleetState(v.opStatus, v.custody) === s).length;
  const c = car?.cost;
  return h('div', { class: 'mini' },
    h('div', { class: 'mini-bar' }, h('span', {}, t('لوحة الأسطول', 'Fleet overview')), h('small', {}, fmtPeriod(d))),
    h('div', { class: 'mini-fleet' },
      h('div', { class: 'mini-fig' }, h('b', {}, num(count('working'))), h('span', {}, t(`من ${num(d.vehicles.length)} تعمل`, `of ${num(d.vehicles.length)} working`))),
      h('div', { class: 'distr' }, states.filter((s) => count(s)).map((s) => h('span', { class: `seg-${s}`, style: `flex:${count(s)}` }))),
      h('ul', { class: 'legend' }, states.filter((s) => count(s)).map((s) => h('li', { class: `st-${s}` }, h('i', { class: 'dot' }), stateLabel(s), h('b', {}, num(count(s))))))),
    car && c && c.perOrder !== null ? h('div', { class: 'mini-car' },
      h('div', { class: 'mini-car-id' }, h('b', {}, car.vehicle.code), h('span', { dir: 'ltr' }, car.vehicle.plate), h('small', {}, `${car.vehicle.make} ${car.vehicle.model}`)),
      carSide(),
      h('div', { class: 'eq mini-eq' },
        h('div', { class: 'eq-term' }, h('b', {}, money(c.net)), h('span', {}, t('ر.س', 'SAR'))),
        h('span', { class: 'eq-op' }, '÷'),
        h('div', { class: 'eq-term' }, h('b', {}, num(c.orders.matched)), h('span', {}, t('طلب', 'orders'))),
        h('span', { class: 'eq-op' }, '='),
        h('div', { class: 'eq-term result' }, h('b', {}, money(c.perOrder)), h('span', {}, t('لكل طلب', 'per order'))))) : null);
}
