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
import { createHash } from "node:crypto";

import { revalidateTag } from "next/cache";

import { createLogger } from "@/lib/log";
import { safeErrorLogFields } from "@/lib/safe-error-log-fields";

/** Next.js ignores tags over 256 characters, and a long domain's slug can be longer. */
export function localisationAuditReportCacheTag(domainSlug: string) {
  return `localisation-audit-report:${createHash("sha256").update(domainSlug).digest("hex")}`;
}

/**
 * Drops the kept report of one audit, in every language. Call it after an audit starts or ends.
 * It never throws: an audit must run even if the pages show its old report for longer.
 */
export function clearLocalisationAuditReportCache(domainSlug: string) {
  try {
    // `expire: 0` makes the next visit wait for the new state instead of showing the old report.
    revalidateTag(localisationAuditReportCacheTag(domainSlug), { expire: 0 });
  } catch (error) {
    createLogger("localisation-audit-report-cache").warn(
      { domainSlug, ...safeErrorLogFields(error) },
      "could not clear the kept localisation audit report",
    );
  }
}
