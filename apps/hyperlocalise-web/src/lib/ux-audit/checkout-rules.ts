/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { CheckoutControl, CheckoutPageControls } from "./checkout-controls-script";

/** What the model says that pressing a control does. */
export const CHECKOUT_EFFECTS = [
  "opens_page",
  "adds_to_cart",
  "chooses_option",
  "closes_notice",
  "continues_checkout",
  "places_order",
  "creates_account",
  "signs_in",
  "sends_message",
  "other",
] as const;
export type CheckoutEffect = (typeof CHECKOUT_EFFECTS)[number];

/** Everything else could buy something, make an account or reach a person. */
const ALLOWED_EFFECTS: ReadonlySet<CheckoutEffect> = new Set([
  "opens_page",
  "adds_to_cart",
  "chooses_option",
  "closes_notice",
  "continues_checkout",
]);

/**
 * An address that belongs to nobody: example.com is reserved for examples (RFC 2606), so a shop's
 * mail about the basket reaches no one.
 */
export const VISITOR_EMAIL = "ux.audit.visitor@example.com";

/**
 * Words on a button that orders or pays. The model is asked too: this list is what holds when the
 * model is wrong. A word too many ends a visit early, a word too few could place an order.
 */
const ORDER_WORDS =
  /\bpay\b|\bpay now|place\b.*\border|complete\b.*\b(?:order|purchase|payment)|confirm\b.*\b(?:order|purchase|payment|booking)|submit\b.*\border|\border now|buy now|purchase|\bbook now|subscribe|zahlungspflichtig|kostenpflichtig|jetzt (?:kaufen|bezahlen|bestellen)|bestellung (?:abschicken|aufgeben)|\bpayer\b|commander|valider (?:la|ma) commande|confirmer|\bpagar\b|realizar (?:el )?pedido|finalizar (?:la )?compra|finalizar (?:o )?pedido|confirmar|comprar ahora|comprar agora|\bpaga\b|completa (?:l')?(?:ordine|acquisto)|conferma|betalen|bestelling plaatsen|betala|slutför|betal\b|zapłać|zamawiam|kupuję|zaplatit|objednat|bayar|buat pesanan|pesan sekarang|đặt hàng|đặt mua|thanh toán|mua ngay|xác nhận|注文(?:を)?(?:確定|する)|確定する|購入(?:する|を確定)|支払|결제|주문|구매|提交订单|提交訂單|下单|下單|支付|付款|确认订单|確認訂單|立即购买|立即購買|สั่งซื้อ|ชำระเงิน|ยืนยัน|оплатить|оформить заказ|подтвердить|ödeme|sipariş|satın al|ادفع|الدفع|تأكيد|إتمام الطلب|לתשלום|בצע הזמנה/iu;

const ACCOUNT_WORDS =
  /create (?:an |your )?account|sign ?up|register|konto (?:erstellen|anlegen)|registrieren|créer (?:un|mon) compte|crear (?:una )?cuenta|criar (?:uma )?conta|crea (?:un )?account|đăng ký|会員登録|アカウントを作成|회원가입|注册|註冊|สมัครสมาชิก|daftar akun|зарегистрир/iu;

/** Whether a control makes an account, whatever the model says. */
export const makesAccount = ({ label }: CheckoutControl) => ACCOUNT_WORDS.test(label);

const PAYMENT_FIELD =
  /\bcc-|card.?(?:number|num|no\b|holder)|cardnumber|(?<![a-z])(?:cvc|cvv|iban)(?![a-z])|security.?code|sort.?code|account.?number/i;

const PAYMENT_CHOICE =
  /pay(?:ment)?[-_\s[\]]*(?:method|type|option|mode|gateway)|cash on delivery|\bcod\b|thanh toán khi nhận|代金引換|貨到付款|货到付款|무통장/i;

const fieldText = ({ name, autocomplete, label }: CheckoutControl) =>
  `${autocomplete} ${name} ${label}`;

/** Whether the page takes a payment, or lets people choose how to pay. We go no further than that. */
export function asksForPayment({ controls, cardFrame }: CheckoutPageControls) {
  return (
    cardFrame ||
    controls.some(
      (control) =>
        (control.kind === "text" && PAYMENT_FIELD.test(fieldText(control))) ||
        (control.kind === "radio" && PAYMENT_CHOICE.test(fieldText(control))),
    )
  );
}

/**
 * Whether we may press a control. A guest can't order before a shop knows who they are, so words
 * such as "Buy now" are refused only once we have filled in a form.
 */
export function mayPress(input: {
  control: CheckoutControl;
  effect: CheckoutEffect;
  hasFilledForm: boolean;
}) {
  const { control, effect, hasFilledForm } = input;
  if (!["link", "button", "radio", "checkbox"].includes(control.kind)) return false;
  if (!ALLOWED_EFFECTS.has(effect)) return false;
  if (makesAccount(control)) return false;
  const isAction = control.kind === "button" || control.kind === "link";
  return !(hasFilledForm && isAction && ORDER_WORDS.test(control.label));
}

/** What to type in a field, or null for a field that we leave empty. */
export function valueToFill(control: CheckoutControl, value: string): string | null {
  if (control.kind !== "text" && control.kind !== "select") return null;
  if (control.type === "password" || control.type === "file") return null;
  const about = fieldText(control);
  if (PAYMENT_FIELD.test(about)) return null;
  // A field that isn't marked as an email gets one from the model all the same.
  if (control.type === "email" || /e-?mail/i.test(about) || value.includes("@")) {
    return VISITOR_EMAIL;
  }
  return value.trim().slice(0, 120) || null;
}

/** Whether a page belongs to the site that the workspace verified, or to a part of it. */
export function isOnVerifiedSite(url: string, siteKey: string) {
  if (!URL.canParse(url)) return false;
  const { hostname, protocol } = new URL(url);
  const host = hostname.toLowerCase();
  return /^https?:$/.test(protocol) && (host === siteKey || host.endsWith(`.${siteKey}`));
}
