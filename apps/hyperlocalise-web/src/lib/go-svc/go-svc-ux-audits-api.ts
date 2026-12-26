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
import type { UxAuditWire } from "@/lib/ux-audit/types";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

/** UX audits: a public website, checked as visitors from several markets. */
export class GoSvcUxAuditsApi {
  constructor(private readonly request: GoSvcRequest) {}

  /** The workspace's newest audit, or null before the first one. */
  latest(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ uxAudit: UxAuditWire | null }>(
      orgPath(organizationSlug, "ux-audits", "latest"),
      options,
    );
  }

  start(
    organizationSlug: string,
    body: { siteUrl: string; markets: Array<{ country: string; locale: string }> },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ uxAudit: UxAuditWire }>(orgPath(organizationSlug, "ux-audits"), {
      method: "POST",
      body,
      ...options,
    });
  }

  cancel(organizationSlug: string, auditId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ uxAudit: UxAuditWire }>(
      orgPath(organizationSlug, "ux-audits", auditId, "cancel"),
      { method: "POST", ...options },
    );
  }

  /** The countries that the website says it is for. */
  suggestMarkets(organizationSlug: string, siteUrl: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ countries: string[] }>(
      orgPath(organizationSlug, "ux-audits", "suggested-markets"),
      { method: "POST", body: { siteUrl }, ...options },
    );
  }
}
