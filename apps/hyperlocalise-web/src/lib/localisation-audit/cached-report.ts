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
import { cache } from "react";
import { unstable_cache } from "next/cache";

import type { GoSvcLocalisationAudit } from "@/lib/go-svc/go-svc-localisation-audits-api";

import { readLocalisationAuditForPage } from "./page-reads";
import { localisationAuditReportCacheTag } from "./report-cache-clear";

const LOCALISATION_AUDIT_REPORT_CACHE_SECONDS = 24 * 60 * 60;

/** Carries an audit that must be read again on the next visit out of the cache unstored. */
class NotKeptError extends Error {
  constructor(readonly audit: GoSvcLocalisationAudit | null) {
    super("This localisation audit is not kept");
  }
}

/**
 * Finished reports are kept until their audit runs again. Everything else is read on each visit:
 * a queued or running audit changes, and a domain without an audit can get one.
 */
async function readKeptAudit(domainSlug: string): Promise<GoSvcLocalisationAudit | null> {
  // An entry past its lifetime is still served while it is read again, and stays if that read
  // finds nothing to keep. The day in the key makes sure a removed audit is gone the next day.
  const day = new Date().toISOString().slice(0, 10);
  const read = unstable_cache(
    async () => {
      const audit = await readLocalisationAuditForPage(domainSlug);
      if (audit?.status !== "succeeded" || audit.report == null) throw new NotKeptError(audit);
      return audit;
    },
    ["localisation-audit-report-v1", domainSlug, day],
    {
      revalidate: LOCALISATION_AUDIT_REPORT_CACHE_SECONDS,
      tags: [localisationAuditReportCacheTag(domainSlug)],
    },
  );
  try {
    return await read();
  } catch (error) {
    if (error instanceof NotKeptError) return error.audit;
    throw error;
  }
}

/**
 * The audit as the public may see it, or null when there is none. A page and its metadata share
 * one read.
 */
export const getLocalisationAuditForPage = cache(async (domainSlug: string) => {
  const audit = await readKeptAudit(domainSlug);
  if (!audit) return null;
  return {
    ...audit,
    statusUpdatedAt: new Date(audit.statusUpdatedAt),
    lastAttemptAt: audit.lastAttemptAt ? new Date(audit.lastAttemptAt) : null,
    completedAt: audit.completedAt ? new Date(audit.completedAt) : null,
    createdAt: new Date(audit.createdAt),
    updatedAt: new Date(audit.updatedAt),
  };
});
