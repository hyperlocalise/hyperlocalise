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
import type { getLocalisationAuditForPage } from "./cached-report";
import {
  isLocalisationAuditRerunnable,
  isLocalisationAuditRetryable,
  localisationAuditRerunAvailableAt,
} from "./store";

type LocalisationAuditForPage = NonNullable<
  Awaited<ReturnType<typeof getLocalisationAuditForPage>>
>;

/** What the browser gets of an audit. Whether it can run again depends on the current time. */
export function localisationAuditPageView(audit: LocalisationAuditForPage) {
  const publicReport = audit.status === "succeeded";
  const inFlight = audit.status === "queued" || audit.status === "running";
  return {
    id: audit.id,
    domainKey: audit.domainKey,
    domainSlug: audit.domainSlug,
    sourceUrl: audit.sourceUrl,
    status: audit.status,
    attemptNumber: audit.attemptNumber,
    progressStage: audit.progressStage,
    progressSnapshot: inFlight ? audit.progressSnapshot : null,
    score: audit.score,
    teaser: audit.teaser,
    report: publicReport ? audit.report : null,
    unlocked: publicReport,
    retryable: isLocalisationAuditRetryable(audit),
    rerunnable: isLocalisationAuditRerunnable(audit),
    rerunAvailableAt: localisationAuditRerunAvailableAt(audit)?.toISOString() ?? null,
    errorCode: audit.errorCode,
    errorMessage: audit.errorMessage,
    completedAt: audit.completedAt?.toISOString() ?? null,
  };
}
