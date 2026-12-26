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
import type { UxAuditEventData } from "@/lib/ux-audit/types";

// The modules load inside the steps: a static import crashes the workflow sandbox, as with
// `@/lib/log` in the deep audit's steps.

/** Null when there is nothing to do: the audit was cancelled, or can't open pages here. */
export async function beginUxAuditStep({ auditId }: UxAuditEventData) {
  "use step";

  const [{ beginUxAudit, finishUxAudit }, { hasUxAuditBrowser }, { createLogger }] =
    await Promise.all([
      import("@/lib/ux-audit/store"),
      import("@/lib/ux-audit/check-market"),
      import("@/lib/log"),
    ]);
  if (!hasUxAuditBrowser()) {
    createLogger("ux-audit").error("ux audit has no browser key", { auditId });
    await finishUxAudit(auditId, "browser_not_configured");
    return null;
  }
  return beginUxAudit(auditId);
}

/** Whether there are pages to judge. */
export async function visitUxAuditMarketStep({ marketId }: { marketId: string }) {
  "use step";

  const { visitUxAuditMarket } = await import("@/lib/ux-audit/check-market");
  return visitUxAuditMarket(marketId);
}
// A second visit would take the first one's pictures again, and cost the same.
visitUxAuditMarketStep.maxRetries = 0;

/** False when the audit was cancelled. A checkout that breaks leaves the rest of the market. */
export async function visitUxAuditCheckoutStep({ marketId }: { marketId: string }) {
  "use step";

  const { visitUxAuditCheckout } = await import("@/lib/ux-audit/check-market");
  return visitUxAuditCheckout(marketId);
}
// A second walk would start another basket in the shop, and cost the same.
visitUxAuditCheckoutStep.maxRetries = 0;

export async function judgeUxAuditMarketStep({ marketId }: { marketId: string }) {
  "use step";

  const { judgeUxAuditMarket } = await import("@/lib/ux-audit/check-market");
  await judgeUxAuditMarket(marketId);
}
judgeUxAuditMarketStep.maxRetries = 1;

export async function stopUxAuditMarketStep({ marketId }: { marketId: string }) {
  "use step";

  const { stopUxAuditMarket } = await import("@/lib/ux-audit/store");
  await stopUxAuditMarket(marketId, "failed");
}

export async function finishUxAuditStep({ auditId }: UxAuditEventData) {
  "use step";

  const { finishUxAudit } = await import("@/lib/ux-audit/store");
  await finishUxAudit(auditId);
}

/** Tells who set up the weekly repeat, when it found something new or fixed. */
export async function notifyUxAuditStep({ auditId }: UxAuditEventData) {
  "use step";

  const { notifyUxAuditChanged } = await import("@/lib/ux-audit/notify-audit-changed");
  await notifyUxAuditChanged(auditId);
}
