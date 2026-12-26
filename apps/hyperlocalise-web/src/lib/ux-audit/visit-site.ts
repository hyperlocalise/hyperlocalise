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
import type { BrowserContext, Page, Response } from "playwright-core";

import { isAllowedBrowserUrl } from "@/lib/localisation-audit/audit-browser-url-guard";
import { auditErrorLogFields } from "@/lib/localisation-audit/audit-log";
import {
  AUDIT_BROWSER_MOBILE_VIEWPORT,
  AUDIT_BROWSER_NETWORKIDLE_TIMEOUT_MS,
  AUDIT_BROWSER_SETTLE_MS,
  AUDIT_BROWSER_VIEWPORT,
} from "@/lib/localisation-audit/audit-playwright-script";
import { detectLocalisationAuditCrawlBlock } from "@/lib/localisation-audit/crawl-block";
import { createLogger } from "@/lib/log";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import type {
  UxAuditDevice,
  UxAuditPage,
  UxAuditProblem,
} from "@/packages/ux-audits/checking-markets/ux-audit";

import { uxAuditEvidenceExpression, uxAuditPageReportSchema } from "./page-evidence-script";
import { chooseUxAuditPages, type UxAuditPageLink } from "./page-links";
import { UX_AUDIT_PAGES_PER_MARKET, type UxAuditPageEvidence } from "./types";

const logger = createLogger("ux-audit-visit");

export const NAVIGATION_TIMEOUT_MS = 30_000;
/** No new page is opened after this, so that one slow site can't outlive its step. */
const VISIT_BUDGET_MS = 180_000;
/** A longer page is cut here: more than this can't be read in one picture. */
const MAX_CAPTURE_HEIGHT = 3_600;
const CAPTURE_QUALITY = 70;

export const UX_AUDIT_VIEWS = [
  { device: "desktop", viewport: AUDIT_BROWSER_VIEWPORT },
  { device: "phone", viewport: AUDIT_BROWSER_MOBILE_VIEWPORT },
] as const satisfies ReadonlyArray<{ device: UxAuditDevice; viewport: object }>;

export type UxAuditCapturedPage = {
  url: string;
  page: UxAuditPage;
  device: UxAuditDevice;
  response: string | null;
  loadMs: number | null;
  image: Buffer;
  width: number;
  height: number;
  evidence: UxAuditPageEvidence;
};

type VisitInput = {
  context: BrowserContext;
  siteUrl: string;
  /** What the visitor's browser asks the site for, such as `ja-JP`. */
  locale: string;
  /** Called before each device of a page. False ends the visit, such as for a cancelled audit. */
  onLook: (page: UxAuditPage, device: UxAuditDevice) => Promise<boolean>;
  /** Called with each capture. False ends the visit too. */
  onCapture: (captured: UxAuditCapturedPage) => Promise<boolean>;
  now?: () => number;
};

type PageOutcome = { links: UxAuditPageLink[]; url: string; stopped: boolean };

function describeResponse(response: Response | null) {
  if (!response) return null;
  const type = response.headers()["content-type"]?.split(";")[0]?.trim();
  return [response.status(), type].filter(Boolean).join(", ");
}

function problemOf(error: unknown): UxAuditProblem {
  return error instanceof Error && error.name === "TimeoutError" ? "timed_out" : "failed";
}

/** Goes down the page and back, so that pictures that load on the way are there. */
export async function showWholePage(page: Page) {
  await page
    .evaluate(
      `(async () => {
        const end = Math.min(document.documentElement.scrollHeight, ${MAX_CAPTURE_HEIGHT});
        for (let y = 0; y < end; y += window.innerHeight) {
          window.scrollTo(0, y);
          await new Promise((done) => setTimeout(done, 100));
        }
        window.scrollTo(0, 0);
      })()`,
    )
    .catch(() => undefined);
  await page.waitForTimeout(AUDIT_BROWSER_SETTLE_MS);
}

/** What the page shows at its present size: a picture, and the text in it. */
export async function captureView(page: Page, width: number) {
  const { height, links, ...evidence } = uxAuditPageReportSchema.parse(
    await page.evaluate(uxAuditEvidenceExpression(MAX_CAPTURE_HEIGHT)),
  );
  const image = await page.screenshot({
    type: "jpeg",
    quality: CAPTURE_QUALITY,
    scale: "css",
    fullPage: true,
    animations: "disabled",
    clip: { x: 0, y: 0, width, height },
  });
  return { image, width, height, evidence, links };
}

/** Asks for pages in the language of the market's visitors. */
export async function speakLocale(context: BrowserContext, locale: string) {
  const [language] = locale.split("-");
  await context.setExtraHTTPHeaders({ "Accept-Language": `${locale},${language};q=0.9` });
}

async function lookAtPage(
  input: VisitInput,
  target: { url: string; page: UxAuditPage },
): Promise<Result<PageOutcome, UxAuditProblem>> {
  if (!(await isAllowedBrowserUrl(target.url))) return err("failed");
  const now = input.now ?? Date.now;
  const page = await input.context.newPage();
  try {
    let links: UxAuditPageLink[] = [];
    let response: Response | null = null;
    let loadMs: number | null = null;
    for (const { device, viewport } of UX_AUDIT_VIEWS) {
      if (!(await input.onLook(target.page, device))) {
        return ok({ links, url: page.url(), stopped: true });
      }
      await page.setViewportSize(viewport);
      if (device === UX_AUDIT_VIEWS[0].device) {
        const startedAt = now();
        response = await page.goto(target.url, {
          waitUntil: "load",
          timeout: NAVIGATION_TIMEOUT_MS,
        });
        loadMs = Math.round(now() - startedAt);
        await page
          .waitForLoadState("networkidle", { timeout: AUDIT_BROWSER_NETWORKIDLE_TIMEOUT_MS })
          .catch(() => undefined);
      }
      await showWholePage(page);

      // A page can move on to another address by itself, at any time.
      const url = page.url();
      if (!(await isAllowedBrowserUrl(url))) return err("failed");
      const status = response?.status() ?? 0;
      if (detectLocalisationAuditCrawlBlock(status, await page.content())) return err("blocked");
      if (status >= 400) return err("failed");

      const { links: found, ...view } = await captureView(page, viewport.width);
      if (device === UX_AUDIT_VIEWS[0].device) links = found;
      const kept = await input.onCapture({
        ...view,
        url,
        page: target.page,
        device,
        response: describeResponse(response),
        loadMs,
      });
      if (!kept) return ok({ links, url, stopped: true });
    }
    return ok({ links, url: page.url(), stopped: false });
  } catch (error) {
    logger.warn("ux audit page failed", { page: target.page, ...auditErrorLogFields(error) });
    return err(problemOf(error));
  } finally {
    await page.close().catch(() => undefined);
  }
}

/**
 * Opens a website's public pages as one visitor, first in a wide window and then at a phone's
 * width. It reads only: it sends no form, signs in nowhere, and leaves a page that blocks it.
 * Without the first page there is no result. A later page that fails is left out.
 */
export async function visitUxAuditSite(
  input: VisitInput,
): Promise<Result<{ stopped: boolean }, UxAuditProblem>> {
  const now = input.now ?? Date.now;
  const startedAt = now();
  await speakLocale(input.context, input.locale);

  const home = await lookAtPage(input, { url: input.siteUrl, page: "home" });
  if (isErr(home)) return home;
  if (home.value.stopped) return ok({ stopped: true });

  const targets = chooseUxAuditPages({
    // A site can send visitors to the address of their country, such as example.co.jp.
    siteUrl: home.value.url,
    homeUrl: home.value.url,
    links: home.value.links,
    limit: UX_AUDIT_PAGES_PER_MARKET - 1,
  });
  for (const target of targets) {
    if (now() - startedAt > VISIT_BUDGET_MS) break;
    const looked = await lookAtPage(input, target);
    if (isErr(looked)) {
      // More requests after a block would be asking again after a no.
      if (looked.error === "blocked") return looked;
      continue;
    }
    if (looked.value.stopped) return ok({ stopped: true });
  }
  return ok({ stopped: false });
}
