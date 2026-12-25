import { ApiError, type Backend, type Dashboard, type VehicleView } from '../api.js';
import { h, icon } from '../dom.js';
import { cars, day, getLang, money, normDigits, num, period as fmtPeriod, setLang, t, tl } from '../i18n.js';
import { fleetState, stateLabel, type FleetState } from '../labels.js';
import { brand, demoTag } from '../shell.js';
import { parts, stack } from './common.js';

type Opts = { backend: Backend; isDemo: boolean; onIn: () => void; rerender: () => void; /** سبب العودة لصفحة الدخول (انتهاء الجلسة مثلًا) */ notice?: { ar: string; en: string } | null };
const langBtn = (rerender: () => void) => h('button', { type: 'button', class: 'tb-btn', 'aria-label': t('English', 'العربية'), onclick: () => { setLang(getLang() === 'ar' ? 'en' : 'ar'); rerender(); } }, getLang() === 'ar' ? 'EN' : 'ع');

export function loginPage(o: Opts) {
  const msg = h('div', { 'aria-live': 'polite' }, o.notice ? h('p', { class: 'notice info', role: 'status' }, tl(o.notice)) : null);
  const fail = (e: unknown) => msg.replaceChildren(h('p', { class: 'notice bad', role: 'alert' }, e instanceof ApiError ? tl(e) : t('حدث خطأ غير متوقع.', 'Unexpected error.')));

  let choose: HTMLElement;
  if (o.isDemo) {
    const pick = (role: 'owner' | 'ops' | 'driver') => async (e: Event) => {
      const b = e.currentTarget as HTMLButtonElement; b.setAttribute('aria-busy', 'true');
      try { await o.backend.loginDemo!(role); o.onIn(); } catch (err) { fail(err); } finally { b.removeAttribute('aria-busy'); }
    };
    const role = (r: 'owner' | 'ops' | 'driver', ic: 'Building2' | 'LayoutDashboard' | 'Smartphone', ar: string, en: string, dar: string, den: string) =>
      h('button', { type: 'button', class: 'role', onclick: pick(r) },
        icon(ic, { size: 20 }),
        h('span', { class: 'role-txt' }, h('b', {}, t(ar, en)), h('small', {}, t(dar, den))),
        icon('ChevronRight', { cls: 'flip role-go', size: 17 }));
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
      // الرقم قد يُكتب بلوحة عربية: يُرسل بأرقام لاتينية
      try { await o.backend.login!(normDigits(phone.value).trim(), pw.value); pw.value = ''; o.onIn(); } catch (err) { fail(err); } finally { btn.disabled = false; }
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
      h('div', { class: 'login-top' }, brand(),
        h('div', { class: 'login-tools' }, o.isDemo ? demoTag() : null,
          langBtn(o.rerender))),
      h('div', { class: 'login-copy' },
        h('h1', {}, t('كم تكلّفك كل سيارة، لكل طلب.', 'What each car costs you, per order.')),
        h('p', {}, t('العهدة والحالة والمصاريف المعتمدة لأسطول التوصيل، في مكان واحد.', 'Custody, status and approved costs for your delivery fleet, in one place.'))),
      choose),
    h('section', { class: 'login-art' }, preview));
}

/**
 * حساب بكلمة مرور مؤقتة: الخادم يرفض كل طلب حتى تُغيَّر. تغييرها اليوم في المنصة الكاملة فقط
 * (لا توجد نقطة API لها بعد)، فنوجّه المستخدم إليها ثم يدخل هنا بالكلمة الجديدة. لا نموذج يوهم بالتغيير.
 */
export function mustChangePage(o: { serverUrl: string | null; rerender: () => void; signOut: () => void }) {
  return h('div', { class: 'login' },
    h('section', { class: 'login-main' },
      h('div', { class: 'login-top' }, brand(), h('div', { class: 'login-tools' }, langBtn(o.rerender))),
      h('div', { class: 'login-copy' },
        h('h1', {}, t('غيّر كلمة المرور المؤقتة أولًا', 'Change your temporary password first')),
        h('p', {}, t('حسابك ما زال بكلمة مرور مؤقتة، والخادم لا يفتح أي صفحة قبل تغييرها. غيّرها من المنصة الكاملة، ثم سجّل الدخول هنا بالكلمة الجديدة.', 'Your account still has a temporary password, and the server will not open any page until you change it. Change it in the full platform, then sign in here with the new password.'))),
      h('div', { class: 'choose', 'data-testid': 'must-change' },
        o.serverUrl ? h('a', { class: 'btn primary block', href: `${o.serverUrl}/change-password`, target: '_blank', rel: 'noopener noreferrer' }, t('فتح صفحة تغيير كلمة المرور', 'Open the change-password page')) : null,
        h('button', { type: 'button', class: 'btn block', onclick: o.signOut }, t('غيّرتها، سجّل دخولي من جديد', 'I changed it, sign me in again')),
        h('p', { class: 'hint-note' }, icon('Info', { size: 15 }), t('إن لم تستطع فتح المنصة الكاملة، اطلب المساعدة من مالك الحساب أو مسؤول التشغيل.', 'If you cannot open the full platform, ask the account owner or the operations manager for help.')))),
    h('section', { class: 'login-art' }));
}

/** معاينة من بيانات العرض نفسها وبنفس مكونات المنتج: حالات الأسطول، ومعادلة سيارة واحدة. */
function miniPreview(d: Dashboard, car: VehicleView | null) {
  const states: FleetState[] = ['working', 'available', 'reserved', 'stopped'];
  const count = (s: FleetState) => d.vehicles.filter((v) => fleetState(v.opStatus, v.custody) === s).length;
  const c = car?.cost;
  const term = (label: string, v: string, unit = false) => h('div', {}, h('span', {}, label), h('b', {}, h('bdi', { dir: 'ltr' }, v), unit ? h('small', {}, t('ر.س', 'SAR')) : null));
  return h('div', { class: 'mini' },
    h('div', { class: 'panel-x' }, h('div', { class: 'px-h' }, h('strong', {}, t('الأسطول الآن', 'Fleet now')), h('span', { class: 'px-sub' }, cars(d.vehicles.length))),
      h('ul', { class: 'mini-st' }, states.filter((s) => count(s)).map((s) => h('li', { class: `st-${s}` }, h('i', { class: 'dot' }), h('span', {}, stateLabel(s)), h('b', {}, num(count(s))))))),
    car && c && c.perOrder !== null ? h('div', { class: 'panel-x' },
      h('div', { class: 'px-h' }, h('strong', {}, t(`السيارة ${car.vehicle.code}`, `Vehicle ${car.vehicle.code}`)), h('span', { class: 'px-sub' }, c.orders.through ? t(`حتى ${day(c.orders.through)}`, `to ${day(c.orders.through)}`) : fmtPeriod(d))),
      h('div', { class: 'fin eq' }, term(t('صافي التكلفة', 'Net cost'), money(c.orders.net), true), term(t('الطلبات', 'Orders'), num(c.orders.matched)), term(t('لكل طلب', 'Per order'), money(c.perOrder), true)),
      h('div', { class: 'brk-bar' }, stack(parts(c)))) : null);
}
