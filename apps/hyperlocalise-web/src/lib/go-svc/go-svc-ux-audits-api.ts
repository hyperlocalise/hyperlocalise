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
    body: {
      siteUrl: string;
      markets: Array<{ country: string; locale: string }>;
      /** Only for a site that the workspace has verified. */
      includesCheckout: boolean;
      repeatsWeekly: boolean;
    },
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

  /** Whether the workspace has verified the website, so that its checkout can be checked. */
  site(organizationSlug: string, siteUrl: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ verified: boolean }>(
      `${orgPath(organizationSlug, "ux-audits", "site")}?${new URLSearchParams({ url: siteUrl })}`,
      options,
    );
  }

  /** Repeats the newest audit every week, or ends the weekly audit. */
  setRepeating(organizationSlug: string, repeats: boolean, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ uxAudit: UxAuditWire }>(
      orgPath(organizationSlug, "ux-audits", "schedule"),
      { method: repeats ? "PUT" : "DELETE", ...options },
    );
  }

  /** Leaves a problem out of the report and the scores, in later audits too. */
  dismissProblem(organizationSlug: string, problemId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ uxAudit: UxAuditWire }>(
      orgPath(organizationSlug, "ux-audits", "problems", problemId, "dismiss"),
      { method: "POST", ...options },
    );
  }

  restoreProblem(organizationSlug: string, problemId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ uxAudit: UxAuditWire }>(
      orgPath(organizationSlug, "ux-audits", "problems", problemId, "restore"),
      { method: "POST", ...options },
    );
  }

  /** Server only: starts the weekly audits that are due. */
  runDue(options: GoSvcRequestOptions = {}) {
    return this.request.json<{ started: number; postponed: number }>(
      "/internal/ux-audits/run-due",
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
