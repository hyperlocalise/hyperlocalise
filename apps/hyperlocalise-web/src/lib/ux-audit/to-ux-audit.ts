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
import type {
  UxAudit,
  UxAuditCapture,
  UxAuditMarketStatus,
} from "@/packages/ux-audits/checking-markets/ux-audit";

import { uxAuditMarketOf } from "./markets";
import type { UxAuditWire, UxAuditWireCapture } from "./types";

const STATUSES: Record<UxAuditWire["status"], UxAudit["status"]> = {
  queued: "running",
  checking: "running",
  finished: "finished",
  failed: "failed",
  cancelled: "cancelled",
};

function statusOf(market: UxAuditWire["markets"][number]): UxAuditMarketStatus {
  switch (market.status) {
    case "queued":
    case "checked":
      return { code: market.status };
    case "checking":
      return { code: "checking", page: market.page, device: market.device ?? "desktop" };
    case "not_finished":
      return { code: "not_finished", reason: market.reason ?? "failed", page: market.page };
  }
}

/** What go-svc returned, as the screens show it. */
export function toUxAudit(
  wire: UxAuditWire,
  options: {
    /** The language the markets are named in. */
    readerLocale: string;
    fileUrl: (fileId: string) => string;
  },
): UxAudit {
  const names = new Intl.DisplayNames([options.readerLocale], { type: "region" });
  const captureOf = ({ fileId, width, height }: UxAuditWireCapture): UxAuditCapture => ({
    url: options.fileUrl(fileId),
    width,
    height,
  });
  return {
    id: wire.id,
    site: wire.siteKey,
    status: STATUSES[wire.status],
    finishedAt: wire.completedAt,
    pageCount: wire.pageCount,
    devices: ["phone", "desktop"],
    includesCheckout: wire.includesCheckout,
    siteVerified: wire.siteVerified,
    nextRunAt: wire.nextRunAt,
    markets: wire.markets.map((market) => ({
      market: uxAuditMarketOf(market.country, names),
      status: statusOf(market),
      checkout: market.checkout,
      fixed: market.fixed,
      previous: market.previous,
      findings: market.findings.map(
        ({ capture, element, found, expected, visitedAt, response, loadMs, ...finding }) => ({
          ...finding,
          capture: captureOf(capture),
          comparison: null,
          visit: {
            at: visitedAt,
            city: null,
            language: market.locale,
            deviceName: null,
            timeZone: null,
            response,
            loadMs,
            element,
            found,
            expected,
          },
        }),
      ),
    })),
  };
}
