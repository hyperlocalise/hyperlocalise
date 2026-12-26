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
import { describe, expect, it } from "vite-plus/test";

import type { CheckoutControl } from "./checkout-controls-script";
import {
  asksForPayment,
  isOnVerifiedSite,
  mayPress,
  valueToFill,
  VISITOR_EMAIL,
} from "./checkout-rules";

const control = (more: Partial<CheckoutControl>): CheckoutControl => ({
  id: "k0",
  kind: "button",
  label: "",
  type: "",
  name: "",
  autocomplete: "",
  required: false,
  filled: false,
  options: [],
  optionCount: 0,
  ...more,
});

describe("mayPress", () => {
  it.each([
    "Place order",
    "Pay ¥1,980",
    "Complete purchase",
    "Buy now",
    "Zahlungspflichtig bestellen",
    "Payer",
    "Finalizar compra",
    "注文を確定する",
    "결제하기",
    "提交订单",
    "Đặt hàng",
    "Оплатить",
    "إتمام الطلب",
  ])("never presses %s once a form is filled in, whatever the model says", (label) => {
    const press = { control: control({ label }), effect: "continues_checkout" as const };
    expect(mayPress({ ...press, hasFilledForm: true })).toBe(false);
  });

  it("goes from the shop to the details", () => {
    const press = (label: string, hasFilledForm = false) =>
      mayPress({ control: control({ label }), effect: "continues_checkout", hasFilledForm });
    expect(press("Buy now")).toBe(true);
    expect(press("Checkout")).toBe(true);
    expect(press("Continue to delivery", true)).toBe(true);
    expect(press("お届け先へ進む", true)).toBe(true);
  });

  it("makes no account and presses nothing the model calls risky", () => {
    const press = (label: string, effect: Parameters<typeof mayPress>[0]["effect"]) =>
      mayPress({ control: control({ label }), effect, hasFilledForm: false });
    expect(press("Create account", "continues_checkout")).toBe(false);
    expect(press("会員登録", "continues_checkout")).toBe(false);
    expect(press("OK", "places_order")).toBe(false);
    expect(press("Go", "signs_in")).toBe(false);
    expect(press("Send", "sends_message")).toBe(false);
  });
});

describe("asksForPayment", () => {
  it.each([
    [{ kind: "text", autocomplete: "cc-number" }],
    [{ kind: "text", name: "cardNumber" }],
    [{ kind: "text", label: "CVC" }],
    [{ kind: "radio", name: "payment_method", label: "Cash on delivery" }],
  ] as const)("sees it in %o", (field) => {
    expect(asksForPayment({ controls: [control(field)], cardFrame: false })).toBe(true);
  });

  it("sees the frame of a payment service, and not an address form", () => {
    expect(asksForPayment({ controls: [], cardFrame: true })).toBe(true);
    const address = [control({ kind: "text", name: "postcode" }), control({ kind: "radio" })];
    expect(asksForPayment({ controls: address, cardFrame: false })).toBe(false);
  });
});

describe("valueToFill", () => {
  const text = (more: Partial<CheckoutControl>) => control({ kind: "text", ...more });

  it("gives an address that belongs to nobody for every email", () => {
    expect(valueToFill(text({ type: "email" }), "someone@shop.example")).toBe(VISITOR_EMAIL);
    expect(valueToFill(text({ name: "contact_email" }), "x")).toBe(VISITOR_EMAIL);
    expect(valueToFill(text({ label: "メールアドレス" }), "taro@mail.example")).toBe(VISITOR_EMAIL);
  });

  it("leaves passwords, files and payment details empty", () => {
    expect(valueToFill(text({ type: "password" }), "secret")).toBeNull();
    expect(valueToFill(text({ type: "file" }), "a.png")).toBeNull();
    expect(valueToFill(text({ name: "payment_iban" }), "DE00")).toBeNull();
    expect(valueToFill(control({ kind: "checkbox" }), "yes")).toBeNull();
    expect(valueToFill(text({ name: "city" }), " 大阪市 ")).toBe("大阪市");
  });
});

describe("isOnVerifiedSite", () => {
  it("accepts the site and its parts, and no other", () => {
    expect(isOnVerifiedSite("https://www.shop.example/cart", "shop.example")).toBe(true);
    expect(isOnVerifiedSite("https://checkout.shop.example/", "shop.example")).toBe(true);
    expect(isOnVerifiedSite("https://notshop.example/", "shop.example")).toBe(false);
    expect(isOnVerifiedSite("https://shop.example.evil.test/", "shop.example")).toBe(false);
    expect(isOnVerifiedSite("about:blank", "shop.example")).toBe(false);
  });
});
