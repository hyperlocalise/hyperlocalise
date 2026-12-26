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
import {
  createStoredFile,
  discardStoredFile,
  getStoredFileContent,
} from "@/lib/file-storage/records";
import { env } from "@/lib/env";
import { resolveTilionApiKey } from "@/lib/localisation-audit/tilion-api-key";
import {
  openTilionBrowser,
  type OpenTilionBrowser,
  type TilionAuditBrowserError,
  type TilionSessionOptions,
} from "@/lib/localisation-audit/tilion-browser";
import { createLogger } from "@/lib/log";
import { isErr, type Result } from "@/lib/primitives/result/results";
import type { UxAuditProblem } from "@/packages/ux-audits/checking-markets/ux-audit";

import { decideCheckoutStepFor } from "./decide-checkout-step";
import { judgeUxAuditPages } from "./judge-pages";
import {
  completeUxAuditMarket,
  findUxAuditMarket,
  hasVerifiedUxAuditSite,
  listKnownUxAuditProblems,
  listUxAuditCaptures,
  saveUxAuditCapture,
  setUxAuditCheckoutOutcome,
  setUxAuditMarketPlace,
  stopUxAuditMarket,
} from "./store";
import type { UxAuditMarketRow } from "./types";
import { visitUxAuditSite, type UxAuditCapturedPage } from "./visit-site";
import { walkUxAuditCheckout } from "./walk-checkout";

const logger = createLogger("ux-audit");

const JUDGE_TIMEOUT_MS = 200_000;

/** Tilion's own regions. Every other country goes out through a home connection there. */
const TILION_REGIONS: Record<string, string> = { US: "us", DE: "de", SG: "sg" };

export type OpenUxAuditBrowser = (
  session: TilionSessionOptions,
) => Promise<Result<OpenTilionBrowser, TilionAuditBrowserError>>;

const tilionApiKey = () => resolveTilionApiKey({ t3EnvValue: env.TILION_API_KEY }).apiKey;

/** Whether audits can open pages at all here. */
export function hasUxAuditBrowser() {
  return tilionApiKey() !== undefined;
}

const openBrowser: OpenUxAuditBrowser = (session) =>
  openTilionBrowser({ apiKey: tilionApiKey() ?? "", session });

/**
 * A site that blocks us is left alone, so Tilion must not answer its challenges for us.
 */
export function uxAuditSessionFor(country: string): TilionSessionOptions {
  const region = TILION_REGIONS[country];
  return { ...(region ? { region } : { country }), recoversBlockedPages: false };
}

async function keepCapture(
  market: UxAuditMarketRow,
  position: number,
  captured: UxAuditCapturedPage,
) {
  const { image, ...capture } = captured;
  const file = await createStoredFile({
    organizationId: market.organizationId,
    role: "output",
    sourceKind: "job_output",
    filename: `ux-audit-${market.country}-${captured.page}-${captured.device}.jpg`,
    contentType: "image/jpeg",
    content: image,
    metadata: { uxAuditId: market.auditId },
  });
  const kept = await saveUxAuditCapture(market.id, {
    ...capture,
    position,
    storedFileId: file.id,
  }).catch(async (error: unknown) => {
    await discardStoredFile(file);
    throw error;
  });
  if (!kept) await discardStoredFile(file);
  return kept;
}

/**
 * Opens the site as a visitor from the market and keeps what it showed. False when there is
 * nothing to judge: it was cancelled, or it stopped and the market says why.
 */
export async function visitUxAuditMarket(
  marketId: string,
  open: OpenUxAuditBrowser = openBrowser,
): Promise<boolean> {
  const market = await findUxAuditMarket(marketId);
  if (!market) return false;
  if (!(await setUxAuditMarketPlace(marketId, { page: "home", device: "desktop" }))) return false;

  const stop = async (reason: UxAuditProblem) => {
    logger.warn("ux audit market stopped", { auditId: market.auditId, marketId, reason });
    await stopUxAuditMarket(marketId, reason);
    return false;
  };
  const browser = await open(uxAuditSessionFor(market.country));
  if (isErr(browser)) {
    const { error } = browser;
    // Tilion refuses a country it has no connection in.
    const refused =
      error.code === "tilion_session_create_failed" &&
      (error.status === 400 || error.status === 422) &&
      !TILION_REGIONS[market.country];
    return stop(refused ? "country_unavailable" : "failed");
  }
  try {
    // A visit from another country would report the wrong market's problems.
    if (browser.value.countryApplied === false) return await stop("country_unavailable");
    let position = 0;
    const visited = await visitUxAuditSite({
      context: browser.value.context,
      siteUrl: market.siteUrl,
      locale: market.locale,
      onLook: (page, device) => setUxAuditMarketPlace(marketId, { page, device }),
      onCapture: (captured) => keepCapture(market, position++, captured),
    });
    if (isErr(visited)) return await stop(visited.error);
    return !visited.value.stopped;
  } finally {
    await browser.value.close();
  }
}

/**
 * Goes through the checkout as a guest from the market, when the audit includes it. A market whose
 * checkout can't be finished keeps the rest of its result. False when the audit was cancelled.
 */
export async function visitUxAuditCheckout(
  marketId: string,
  open: OpenUxAuditBrowser = openBrowser,
  decideFor = decideCheckoutStepFor,
): Promise<boolean> {
  const market = await findUxAuditMarket(marketId);
  if (!market) return false;
  if (!market.includesCheckout) return true;
  // go-svc checked this at the start. A site can lose its verification while the audit waits.
  if (!(await hasVerifiedUxAuditSite(market.organizationId, market.siteKey))) return true;
  if (!(await setUxAuditMarketPlace(marketId, { page: "checkout", device: "desktop" }))) {
    return false;
  }

  const browser = await open(uxAuditSessionFor(market.country));
  if (isErr(browser)) {
    await setUxAuditCheckoutOutcome(marketId, "failed");
    return true;
  }
  try {
    if (browser.value.countryApplied === false) {
      await setUxAuditCheckoutOutcome(marketId, "failed");
      return true;
    }
    let position = (await listUxAuditCaptures(marketId)).length;
    const walked = await walkUxAuditCheckout({
      context: browser.value.context,
      siteUrl: market.siteUrl,
      siteKey: market.siteKey,
      locale: market.locale,
      decide: decideFor(market),
      onLook: (page, device) => setUxAuditMarketPlace(marketId, { page, device }),
      onCapture: (captured) => keepCapture(market, position++, captured),
    });
    if (walked.stopped) return false;
    await setUxAuditCheckoutOutcome(marketId, walked.outcome);
    logger.info("ux audit checkout walked", {
      auditId: market.auditId,
      marketId,
      outcome: walked.outcome,
    });
    return true;
  } finally {
    await browser.value.close();
  }
}

/** Judges the pages that were kept and saves what is wrong with them. */
export async function judgeUxAuditMarket(marketId: string) {
  const market = await findUxAuditMarket(marketId);
  if (!market) return;
  const captures = await Promise.all(
    (await listUxAuditCaptures(marketId)).map(async (capture) => ({
      capture,
      image: (
        await getStoredFileContent({
          organizationId: market.organizationId,
          fileId: capture.storedFileId,
        })
      ).content,
    })),
  );
  const judged = await judgeUxAuditPages({
    market,
    captures,
    known: await listKnownUxAuditProblems(market),
    signal: AbortSignal.timeout(JUDGE_TIMEOUT_MS),
  });
  await completeUxAuditMarket(market, judged);
  logger.info("ux audit market checked", {
    auditId: market.auditId,
    marketId,
    captureCount: captures.length,
    findingCount: judged.found.length,
    fixedCount: judged.fixedProblemIds.length,
  });
}
