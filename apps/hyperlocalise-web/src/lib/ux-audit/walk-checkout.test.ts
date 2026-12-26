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
import type { BrowserContext } from "playwright-core";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/localisation-audit/audit-browser-url-guard", () => ({
  isAllowedBrowserUrl: async () => true,
}));

import type { CheckoutControl } from "./checkout-controls-script";
import { VISITOR_EMAIL } from "./checkout-rules";
import { walkUxAuditCheckout, type CheckoutDecision, type CheckoutStage } from "./walk-checkout";

const SITE = "https://shop.example/";

type ShopControl = Partial<CheckoutControl> & {
  /** The page that pressing it opens. */
  opens?: string;
};

/** A shop of a few pages. Each control leads to another page. */
function shopWith(pages: Record<string, ShopControl[]>) {
  const pressed: string[] = [];
  const filled: string[] = [];
  let url = "about:blank";
  const controls = () => pages[url] ?? [];
  const page = {
    setViewportSize: async () => undefined,
    goto: async (to: string) => {
      url = to;
    },
    isClosed: () => false,
    waitForLoadState: async () => undefined,
    waitForTimeout: async () => undefined,
    url: () => url,
    title: async () => "Shop",
    content: async () => "<p>Shop</p>",
    screenshot: async () => Buffer.from("jpeg"),
    evaluate: async (expression: string) => {
      if (expression.includes("cardFrame")) {
        return {
          cardFrame: false,
          controls: controls().map(({ opens: _opens, ...control }, index) => ({
            id: `k${index}`,
            kind: "button",
            label: "",
            type: "",
            name: "",
            autocomplete: "",
            required: false,
            filled: false,
            options: [],
            optionCount: 0,
            ...control,
          })),
        };
      }
      return { title: "Shop", language: "en", elements: [], height: 900, links: [] };
    },
    locator: (selector: string) => {
      const control = controls()[Number(/k(\d+)/.exec(selector)?.[1])]!;
      return {
        click: async () => {
          pressed.push(control.label ?? "");
          if (control.opens) url = control.opens;
        },
        fill: async (value: string) => void filled.push(`${control.name}: ${value}`),
      };
    },
  };
  const context = {
    setExtraHTTPHeaders: async () => undefined,
    newPage: async () => page,
    pages: () => [page],
  } as unknown as BrowserContext;
  return { context, pressed, filled };
}

const press = (
  control: string,
  stage: CheckoutStage = "shop",
  effect: CheckoutDecision["effect"] = "continues_checkout",
): CheckoutDecision => ({ stage, action: "press", control, effect, fields: [] });
const fill = (...fields: CheckoutDecision["fields"]): CheckoutDecision => ({
  stage: "details",
  action: "fill",
  control: null,
  effect: "other",
  fields,
});

async function walk(
  shop: ReturnType<typeof shopWith>,
  decisions: CheckoutDecision[],
  onLook = async () => true,
) {
  const kept: string[] = [];
  const result = await walkUxAuditCheckout({
    context: shop.context,
    siteUrl: SITE,
    siteKey: "shop.example",
    locale: "ja-JP",
    decide: async () => decisions.shift() ?? press("k99"),
    onLook,
    onCapture: async ({ page, device }) => {
      kept.push(`${page} ${device}`);
      return true;
    },
  });
  return { ...result, kept };
}

const DETAILS: ShopControl[] = [
  { kind: "text", type: "email", name: "email" },
  { kind: "text", type: "password", name: "password" },
];

describe("walking a checkout", () => {
  it("stops where the shop asks for a payment, with every page on both devices", async () => {
    const shop = shopWith({
      [SITE]: [{ label: "Check out", opens: `${SITE}details` }],
      [`${SITE}details`]: [...DETAILS, { label: "Continue", opens: `${SITE}pay` }],
      [`${SITE}pay`]: [
        { kind: "text", autocomplete: "cc-number" },
        { label: "Pay", opens: `${SITE}thanks` },
      ],
    });
    const walked = await walk(shop, [
      press("k0"),
      fill({ control: "k0", value: "a@b.test" }, { control: "k1", value: "secret" }),
      press("k2", "details"),
    ]);
    expect(walked).toMatchObject({ stopped: false, outcome: "reached_payment" });
    expect(walked.kept).toEqual([
      "checkout desktop",
      "checkout phone",
      "payment desktop",
      "payment phone",
    ]);
    expect(shop.filled).toEqual([`email: ${VISITOR_EMAIL}`]);
    expect(shop.pressed).toEqual(["Check out", "Continue"]);
  });

  it("doesn't order, even when the model says that the button only goes on", async () => {
    const shop = shopWith({
      [SITE]: [...DETAILS, { label: "Place order", opens: `${SITE}thanks` }],
    });
    const walked = await walk(shop, [fill({ control: "k0", value: "x" }), press("k2", "details")]);
    expect(walked.outcome).toBe("reached_payment");
    expect(shop.pressed).toEqual([]);
  });

  it("makes no account", async () => {
    const shop = shopWith({ [SITE]: [{ label: "Create account" }] });
    expect((await walk(shop, [press("k0", "details")])).outcome).toBe("needs_account");
    expect(shop.pressed).toEqual([]);
  });

  it("does nothing on a page of another site", async () => {
    const shop = shopWith({
      [SITE]: [{ label: "Check out", opens: "https://elsewhere.example/" }],
      "https://elsewhere.example/": [{ label: "Go on" }],
    });
    expect((await walk(shop, [press("k0"), press("k0")])).outcome).toBe("stuck");
    expect(shop.pressed).toEqual(["Check out"]);
  });

  it("ends with a cancelled audit", async () => {
    const shop = shopWith({ [SITE]: [{ label: "Check out" }] });
    const walked = await walk(shop, [press("k0", "cart")], async () => false);
    expect(walked).toMatchObject({ stopped: true, kept: [] });
  });

  it("gives up when nothing leads on", async () => {
    expect((await walk(shopWith({ [SITE]: [] }), [])).outcome).toBe("not_found");
  });
});
