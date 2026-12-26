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
import type { BrowserContext, Page } from "playwright-core";

import { isAllowedBrowserUrl } from "@/lib/localisation-audit/audit-browser-url-guard";
import { auditErrorLogFields } from "@/lib/localisation-audit/audit-log";
import {
  AUDIT_BROWSER_NETWORKIDLE_TIMEOUT_MS,
  AUDIT_BROWSER_SETTLE_MS,
} from "@/lib/localisation-audit/audit-playwright-script";
import { detectLocalisationAuditCrawlBlock } from "@/lib/localisation-audit/crawl-block";
import { createLogger } from "@/lib/log";

import {
  CONTROL_ATTRIBUTE,
  checkoutControlsExpression,
  checkoutControlsSchema,
  type CheckoutControl,
  type CheckoutPageControls,
} from "./checkout-controls-script";
import {
  asksForPayment,
  isOnVerifiedSite,
  makesAccount,
  mayPress,
  valueToFill,
  type CheckoutEffect,
} from "./checkout-rules";
import type { UxAuditCheckoutOutcome } from "./types";
import {
  captureView,
  NAVIGATION_TIMEOUT_MS,
  showWholePage,
  speakLocale,
  UX_AUDIT_VIEWS,
  type UxAuditCapturedPage,
} from "./visit-site";

const logger = createLogger("ux-audit-checkout");

/** From the home page to the payment, with a few wrong turns. */
const MAX_STEPS = 18;
/** Pages of the checkout that are kept, each on both devices. */
const MAX_VIEWS = 5;
/** No new step starts after this, so that a slow shop can't outlive the workflow step. */
const WALK_BUDGET_MS = 200_000;
const ACTION_TIMEOUT_MS = 8_000;

export type CheckoutStage =
  | "shop"
  | "cart"
  | "details"
  | "payment"
  | "account_needed"
  | "nothing_to_buy";

export type CheckoutDecision = {
  stage: CheckoutStage;
  /** Presses one control, fills in fields, or stops. */
  action: "press" | "fill" | "stop";
  control: string | null;
  effect: CheckoutEffect;
  fields: Array<{ control: string; value: string }>;
};

export type CheckoutView = {
  url: string;
  title: string;
  controls: readonly CheckoutControl[];
  /** What the visitor sees now, as a JPEG. */
  image: Buffer;
  /** What was done before this, the newest last. */
  history: readonly string[];
};

export type DecideCheckoutStep = (view: CheckoutView) => Promise<CheckoutDecision>;

export type CheckoutCapture = Omit<UxAuditCapturedPage, "page"> & { page: "checkout" | "payment" };

type WalkInput = {
  context: BrowserContext;
  siteUrl: string;
  /** The host that the workspace verified. We act on its pages only. */
  siteKey: string;
  locale: string;
  decide: DecideCheckoutStep;
  /** Called before each picture. False ends the walk, such as for a cancelled audit. */
  onLook: (page: "checkout" | "payment", device: UxAuditCapturedPage["device"]) => Promise<boolean>;
  onCapture: (captured: CheckoutCapture) => Promise<boolean>;
  now?: () => number;
};

const DESKTOP = UX_AUDIT_VIEWS[0];

async function readControls(page: Page): Promise<CheckoutPageControls> {
  return checkoutControlsSchema.parse(await page.evaluate(checkoutControlsExpression));
}

async function settle(page: Page) {
  await page
    .waitForLoadState("domcontentloaded", { timeout: NAVIGATION_TIMEOUT_MS })
    .catch(() => undefined);
  await page
    .waitForLoadState("networkidle", { timeout: AUDIT_BROWSER_NETWORKIDLE_TIMEOUT_MS })
    .catch(() => undefined);
  await page.waitForTimeout(AUDIT_BROWSER_SETTLE_MS);
}

/** The same control after the page was read again, when it is still there. */
function sameControl(before: CheckoutPageControls, after: CheckoutPageControls, id: string) {
  const isLike = (one: CheckoutControl) => (other: CheckoutControl) =>
    one.kind === other.kind && one.label === other.label && one.name === other.name;
  const wanted = before.controls.find((control) => control.id === id);
  if (!wanted) return null;
  const place = before.controls.filter(isLike(wanted)).indexOf(wanted);
  return after.controls.filter(isLike(wanted))[place] ?? null;
}

const locate = (page: Page, { id }: CheckoutControl) =>
  page.locator(`[${CONTROL_ATTRIBUTE}="${id}"]`);

async function fillField(page: Page, control: CheckoutControl, value: string) {
  const field = locate(page, control);
  if (control.kind === "select") {
    await field.selectOption({ label: value }, { timeout: ACTION_TIMEOUT_MS });
  } else {
    await field.fill(value, { timeout: ACTION_TIMEOUT_MS });
  }
}

/**
 * Goes through a shop's checkout as a guest, up to the payment, and keeps what each page of it
 * showed. It never pays, orders, signs in or makes an account: `checkout-rules.ts` holds that,
 * whatever the model asks for. Only for a site that the workspace has verified.
 */
export async function walkUxAuditCheckout(
  input: WalkInput,
): Promise<{ stopped: boolean; outcome: UxAuditCheckoutOutcome }> {
  const now = input.now ?? Date.now;
  const startedAt = now();
  const history: string[] = [];
  const kept = new Set<string>();
  let hasFilledForm = false;
  const end = (outcome: UxAuditCheckoutOutcome) => ({ stopped: false, outcome });

  /** False when the audit was cancelled. */
  const keep = async (page: Page, kind: "checkout" | "payment") => {
    for (const { device, viewport } of UX_AUDIT_VIEWS) {
      if (!(await input.onLook(kind, device))) return false;
      await page.setViewportSize(viewport);
      await showWholePage(page);
      const { links: _links, ...view } = await captureView(page, viewport.width);
      // The same page again says nothing new, unless it now shows an error.
      const { pathname } = new URL(page.url());
      const texts = view.evidence.elements.map(({ text }) => text).join("\n");
      const key = `${device} ${pathname} ${texts}`;
      if (kept.has(key)) continue;
      kept.add(key);
      const saved = await input.onCapture({
        ...view,
        url: page.url(),
        page: kind,
        device,
        response: null,
        loadMs: null,
      });
      if (!saved) return false;
    }
    await page.setViewportSize(DESKTOP.viewport);
    return true;
  };

  try {
    await speakLocale(input.context, input.locale);
    if (!(await isAllowedBrowserUrl(input.siteUrl))) return end("failed");
    const first = await input.context.newPage();
    await first.setViewportSize(DESKTOP.viewport);
    await first.goto(input.siteUrl, { waitUntil: "load", timeout: NAVIGATION_TIMEOUT_MS });

    for (let step = 0; step < MAX_STEPS && now() - startedAt < WALK_BUDGET_MS; step += 1) {
      // A shop can open its checkout in a new tab.
      const page = input.context.pages().findLast((candidate) => !candidate.isClosed()) ?? first;
      await settle(page);
      const url = page.url();
      if (!(await isAllowedBrowserUrl(url))) return end("failed");
      if (detectLocalisationAuditCrawlBlock(200, await page.content())) return end("blocked");
      // Another company's page isn't ours to act on, such as a payment service's.
      if (!isOnVerifiedSite(url, input.siteKey)) {
        return end(hasFilledForm ? "reached_payment" : "stuck");
      }

      const controls = await readControls(page);
      if (asksForPayment(controls)) {
        return (await keep(page, "payment"))
          ? end("reached_payment")
          : { stopped: true, outcome: "stuck" };
      }
      const decision = await input.decide({
        url,
        title: await page.title(),
        controls: controls.controls,
        image: await page.screenshot({ type: "jpeg", quality: 60, scale: "css" }),
        history,
      });
      const { stage } = decision;
      if (stage === "cart" || stage === "details" || stage === "payment") {
        const views = kept.size / UX_AUDIT_VIEWS.length;
        if (views < MAX_VIEWS || stage === "payment") {
          const goesOn = await keep(page, stage === "payment" ? "payment" : "checkout");
          if (!goesOn) return { stopped: true, outcome: "stuck" };
        }
      }
      if (stage === "payment") return end("reached_payment");
      if (stage === "account_needed") return end("needs_account");
      if (stage === "nothing_to_buy") return end("not_found");
      if (decision.action === "stop") return end(kept.size ? "stuck" : "not_found");

      // The pictures changed the size of the page, which can draw its controls again.
      const present = await readControls(page);
      if (decision.action === "fill") {
        let count = 0;
        for (const { control: id, value } of decision.fields) {
          const control = sameControl(controls, present, id);
          const text = control && valueToFill(control, value);
          if (!control || !text) continue;
          await fillField(page, control, text).then(
            () => {
              count += 1;
              hasFilledForm ||= control.type !== "search";
            },
            () => history.push(`"${control.label}" could not be filled in`),
          );
        }
        history.push(`Filled in ${count} fields`);
        continue;
      }
      const control = decision.control && sameControl(controls, present, decision.control);
      if (!control) {
        history.push("That control was not on the page");
        continue;
      }
      if (!mayPress({ control, effect: decision.effect, hasFilledForm })) {
        logger.info("ux audit checkout refused a press", { effect: decision.effect });
        const { effect } = decision;
        if (effect === "creates_account" || effect === "signs_in" || makesAccount(control)) {
          return end("needs_account");
        }
        // Past the details there is only the order, so this is as far as a guest goes.
        return end(hasFilledForm && stage === "details" ? "reached_payment" : "stuck");
      }
      await locate(page, control)
        .click({ timeout: ACTION_TIMEOUT_MS })
        .then(
          () => history.push(`Pressed "${control.label}"`),
          () => history.push(`"${control.label}" could not be pressed`),
        );
    }
    return end(kept.size ? "stuck" : "not_found");
  } catch (error) {
    logger.warn("ux audit checkout failed", auditErrorLogFields(error));
    return end("failed");
  }
}
