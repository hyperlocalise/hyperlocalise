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
import type { DomainResearchCatalog } from "@/lib/domains/research-prototype";
import type { GscDateRange } from "@/lib/gsc/constants";
import type { GscInspection, GscPerformanceSnapshot } from "@/lib/gsc/types";
import type { LinkedDomainPublic } from "@/lib/linked-domains/types";
import type { DomainOverview } from "@/lib/domains/domain-overview";
import type {
  LocalisationDeepAuditDetailResponse,
  LocalisationDeepAuditFindingQuery,
  LocalisationDeepAuditPageRow,
  LocalisationDeepAuditRun,
  LocalisationDeepAuditRunListItem,
} from "@/lib/localisation-audit/deep/types";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { GoSvcClientError, orgPath, type GoSvcRequest } from "./go-svc-request";

function researchPath(organizationSlug: string, linkedDomainId: string, ...rest: string[]) {
  return orgPath(
    organizationSlug,
    "domains",
    "linked-domains",
    linkedDomainId,
    "research",
    ...rest,
  );
}

function searchConsolePath(organizationSlug: string, linkedDomainId: string, ...rest: string[]) {
  return orgPath(
    organizationSlug,
    "domains",
    "linked-domains",
    linkedDomainId,
    "search-console",
    ...rest,
  );
}

function linkedDomainsPath(organizationSlug: string, ...rest: string[]) {
  return orgPath(organizationSlug, "domains", "linked-domains", ...rest);
}

async function readJsonBody<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch (cause) {
    throw new GoSvcClientError({
      code: "invalid_response",
      message: "go-svc returned an invalid JSON response",
      status: response.status,
      cause,
    });
  }
}

async function ensureOk(response: Response, body: { message?: string; error?: string }) {
  if (response.ok) {
    return;
  }
  throw new GoSvcClientError({
    code: typeof body.error === "string" && body.error ? body.error : "http_error",
    message:
      typeof body.message === "string" && body.message
        ? body.message
        : `go-svc request failed with status ${response.status}`,
    status: response.status,
  });
}

/** go-svc's maxRankCheckBatchSize: it refuses a request with more. */
const MAX_TRACKED_KEYWORDS_PER_REQUEST = 20;

export class GoSvcDomainsApi {
  constructor(private readonly request: GoSvcRequest) {}

  listLinkedDomains(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ linkedDomains: LinkedDomainPublic[] }>(
      linkedDomainsPath(organizationSlug),
      options,
    );
  }

  getLinkedDomain(
    organizationSlug: string,
    linkedDomainId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ linkedDomain: LinkedDomainPublic }>(
      linkedDomainsPath(organizationSlug, linkedDomainId),
      options,
    );
  }

  getLinkedDomainAudit(
    organizationSlug: string,
    linkedDomainId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      audit: import("@/lib/linked-domains/types").LinkedDomainAuditDetail;
    }>(linkedDomainsPath(organizationSlug, linkedDomainId, "audit"), options);
  }

  createLinkedDomain(
    organizationSlug: string,
    body: { domain?: string; domainSlug?: string; marketIds: string[] },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ linkedDomain: LinkedDomainPublic }>(
      linkedDomainsPath(organizationSlug),
      {
        method: "POST",
        body,
        ...options,
      },
    );
  }

  verifyLinkedDomain(
    organizationSlug: string,
    linkedDomainId: string,
    body: {
      method: "dns_txt" | "html_file" | "meta_tag";
      projectId?: string;
      createProject?: boolean;
      marketIds?: string[];
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ linkedDomain: LinkedDomainPublic }>(
      linkedDomainsPath(organizationSlug, linkedDomainId, "verify"),
      {
        method: "POST",
        body,
        ...options,
      },
    );
  }

  recommendLinkedDomainMarkets(
    organizationSlug: string,
    linkedDomainId: string,
    body: { method: "dns_txt" | "html_file" | "meta_tag" },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      marketRecommendations: {
        candidates: Array<{
          marketId: string;
          organicCount: number;
          organicEtv: number;
          top10Count: number;
          hasOrganicVisibility: boolean;
        }>;
        recommended: Array<{
          marketId: string;
          organicCount: number;
          organicEtv: number;
          top10Count: number;
          hasOrganicVisibility: boolean;
        }>;
      };
    }>(linkedDomainsPath(organizationSlug, linkedDomainId, "market-recommendations"), {
      method: "POST",
      body,
      ...options,
    });
  }

  updateLinkedDomainMarkets(
    organizationSlug: string,
    linkedDomainId: string,
    body: { marketIds: string[] },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ linkedDomain: LinkedDomainPublic }>(
      linkedDomainsPath(organizationSlug, linkedDomainId, "markets"),
      {
        method: "PATCH",
        body,
        ...options,
      },
    );
  }

  updateLinkedDomainProject(
    organizationSlug: string,
    linkedDomainId: string,
    body: { projectId: string | null },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ linkedDomain: LinkedDomainPublic }>(
      linkedDomainsPath(organizationSlug, linkedDomainId, "project"),
      {
        method: "PATCH",
        body,
        ...options,
      },
    );
  }

  cancelLinkedDomainClaim(
    organizationSlug: string,
    linkedDomainId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(linkedDomainsPath(organizationSlug, linkedDomainId), {
      method: "DELETE",
      ...options,
    });
  }

  listDeepAudits(
    organizationSlug: string,
    linkedDomainId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ deepAudits: LocalisationDeepAuditRunListItem[] }>(
      linkedDomainsPath(organizationSlug, linkedDomainId, "deep-audits"),
      options,
    );
  }

  startDeepAudit(
    organizationSlug: string,
    linkedDomainId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ deepAudit: LocalisationDeepAuditRun }>(
      linkedDomainsPath(organizationSlug, linkedDomainId, "deep-audits"),
      { method: "POST", ...options },
    );
  }

  getDeepAudit(
    organizationSlug: string,
    linkedDomainId: string,
    runId: string,
    query: LocalisationDeepAuditFindingQuery = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<LocalisationDeepAuditDetailResponse>(
      linkedDomainsPath(organizationSlug, linkedDomainId, "deep-audits", runId),
      { query, ...options },
    );
  }

  listDeepAuditPages(
    organizationSlug: string,
    linkedDomainId: string,
    runId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ pages: LocalisationDeepAuditPageRow[] }>(
      linkedDomainsPath(organizationSlug, linkedDomainId, "deep-audits", runId, "pages"),
      options,
    );
  }

  cancelDeepAudit(
    organizationSlug: string,
    linkedDomainId: string,
    runId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ deepAudit: LocalisationDeepAuditRun }>(
      linkedDomainsPath(organizationSlug, linkedDomainId, "deep-audits", runId),
      { method: "DELETE", ...options },
    );
  }

  async getResearch(
    organizationSlug: string,
    linkedDomainId: string,
    options: GoSvcRequestOptions = {},
  ): Promise<{ catalog: DomainResearchCatalog | null; linkedDomain?: LinkedDomainPublic }> {
    const response = await this.request.response(
      researchPath(organizationSlug, linkedDomainId),
      options,
    );
    if (response.status === 404) {
      return { catalog: null, linkedDomain: undefined };
    }
    const body = await readJsonBody<{
      catalog?: DomainResearchCatalog;
      linkedDomain?: LinkedDomainPublic;
      message?: string;
      error?: string;
    }>(response);
    await ensureOk(response, body);
    if (!body.catalog) {
      throw new GoSvcClientError({
        code: "invalid_response",
        message: "go-svc returned research without a catalog",
        status: response.status,
      });
    }
    return { catalog: body.catalog, linkedDomain: body.linkedDomain };
  }

  async getOverview(
    organizationSlug: string,
    linkedDomainId: string,
    marketId: string,
    options: GoSvcRequestOptions = {},
  ): Promise<DomainOverview | null> {
    const response = await this.request.response(
      researchPath(organizationSlug, linkedDomainId, "overview"),
      { query: { marketId }, ...options },
    );
    const body = await readJsonBody<{
      overview?: DomainOverview | null;
      message?: string;
      error?: string;
    }>(response);
    await ensureOk(response, body);
    return body.overview ?? null;
  }

  refreshOverview(
    organizationSlug: string,
    linkedDomainId: string,
    body: { marketId: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ overview: DomainOverview }>(
      researchPath(organizationSlug, linkedDomainId, "overview", "refresh"),
      { method: "POST", body, ...options },
    );
  }

  expandKeywords(
    organizationSlug: string,
    linkedDomainId: string,
    body: { seedKeyword: string; marketId: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      ideas: import("@/lib/domains/research-prototype").KeywordIdea[];
      cpcCurrency?: string;
      capturedAt?: string;
    }>(researchPath(organizationSlug, linkedDomainId, "keywords", "expand"), {
      method: "POST",
      body,
      ...options,
    });
  }

  saveKeywords(
    organizationSlug: string,
    linkedDomainId: string,
    body: {
      marketId: string;
      seedKeyword?: string;
      capturedAt?: string;
      keywords: Array<{
        keyword: string;
        volume: number;
        kd: number;
        cpc: number;
        competition?: number;
        monthlySearches?: { month: string; volume: number }[];
        capturedAt?: string;
        intent: string;
      }>;
    },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(researchPath(organizationSlug, linkedDomainId, "keywords", "save"), {
      method: "POST",
      body,
      ...options,
    });
  }

  inspectSerp(
    organizationSlug: string,
    linkedDomainId: string,
    body: { keyword: string; marketId: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{
      results: import("@/lib/domains/research-prototype").SerpResult[];
      capturedAt?: string;
      cached?: boolean;
    }>(researchPath(organizationSlug, linkedDomainId, "serp"), {
      method: "POST",
      body,
      ...options,
    });
  }

  /** Checks the keywords' rankings and follows them, in as many requests as that takes. */
  async trackRanks(
    organizationSlug: string,
    linkedDomainId: string,
    body: {
      marketId: string;
      device?: "desktop" | "mobile";
      keywords: Array<{
        keyword: string;
        volume?: number;
        kd?: number;
        cpc?: number;
        intent?: string;
      }>;
    },
    options: GoSvcRequestOptions = {},
  ) {
    for (let start = 0; start < body.keywords.length; start += MAX_TRACKED_KEYWORDS_PER_REQUEST) {
      await this.request.empty(researchPath(organizationSlug, linkedDomainId, "ranks"), {
        method: "POST",
        body: {
          ...body,
          keywords: body.keywords.slice(start, start + MAX_TRACKED_KEYWORDS_PER_REQUEST),
        },
        ...options,
      });
    }
  }

  refreshRanks(
    organizationSlug: string,
    linkedDomainId: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(researchPath(organizationSlug, linkedDomainId, "ranks", "refresh"), {
      method: "POST",
      ...options,
    });
  }

  async getSearchConsole(
    organizationSlug: string,
    linkedDomainId: string,
    query: { dateRange: GscDateRange; locale?: string | null },
    options: GoSvcRequestOptions = {},
  ): Promise<GscPerformanceSnapshot> {
    const response = await this.request.response(
      searchConsolePath(organizationSlug, linkedDomainId),
      { query, ...options },
    );
    const body = await readJsonBody<{
      searchConsole?: GscPerformanceSnapshot;
      message?: string;
      error?: string;
    }>(response);
    await ensureOk(response, body);
    if (!body.searchConsole) {
      throw new GoSvcClientError({
        code: "invalid_response",
        message: "go-svc returned Search Console without a snapshot",
        status: response.status,
      });
    }
    return body.searchConsole;
  }

  inspectSearchConsole(
    organizationSlug: string,
    linkedDomainId: string,
    body: { url: string },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ inspection: GscInspection }>(
      searchConsolePath(organizationSlug, linkedDomainId, "inspect"),
      { method: "POST", body, ...options },
    );
  }
}
