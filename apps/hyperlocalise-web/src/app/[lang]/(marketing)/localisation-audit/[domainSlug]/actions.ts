"use server";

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
import { getLocalisationAuditForPage } from "@/lib/localisation-audit/cached-report";
import { isValidDomainSlug } from "@/lib/localisation-audit/domain-slug";
import { localisationAuditPageView } from "@/lib/localisation-audit/page-view";

/** The audit as its page shows it. The page of a running audit asks for it every few seconds. */
export async function readLocalisationAuditAction(domainSlug: string) {
  if (typeof domainSlug !== "string" || !isValidDomainSlug(domainSlug)) return null;
  const audit = await getLocalisationAuditForPage(domainSlug);
  return audit && localisationAuditPageView(audit);
}
