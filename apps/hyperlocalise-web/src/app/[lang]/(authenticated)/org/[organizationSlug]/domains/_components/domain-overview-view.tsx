"use client";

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
import { isLiveDomainResearchId } from "@/lib/domains/research-prototype";
import { getDomainMetricHistory } from "@/lib/domains/research-metric-history";
import { DomainOverview } from "@/packages/domains/researching-domains/domain-overview";

import { useDomainResearchCatalog } from "./domain-research-context";
import { useDomainOverview } from "./use-domain-overview";

export function DomainOverviewView({
  linkedDomainId,
  organizationSlug,
  canRefresh = false,
}: {
  linkedDomainId: string;
  organizationSlug?: string;
  canRefresh?: boolean;
}) {
  const catalog = useDomainResearchCatalog(linkedDomainId);
  const domain = catalog?.domain;
  const live = Boolean(organizationSlug && isLiveDomainResearchId(linkedDomainId));
  const marketId = catalog?.market.id ?? domain?.locales[0]?.id ?? "";
  const overview = useDomainOverview(organizationSlug ?? "", linkedDomainId, marketId);
  if (!catalog || !domain) return null;

  return (
    <DomainOverview
      figures={{
        ...domain,
        // A domain without a label has never been researched, so its 0 is not a result.
        traffic: domain.trafficLabel === null ? null : domain.traffic,
        keywordCount: domain.keywordCountLabel === null ? null : domain.keywordCount,
      }}
      snapshot={(live && overview.data) || null}
      history={getDomainMetricHistory(linkedDomainId)}
      sampleRankings={
        live
          ? undefined
          : {
              topKeywords: catalog.overviewKeywords.map((row) => ({
                keyword: row.keyword,
                position: row.position,
                volume: row.volume,
                etv: row.traffic,
              })),
              topPages: catalog.overviewPages.map((row) => ({
                page: row.path,
                keywordCount: row.keywords,
                etv: row.traffic,
              })),
            }
      }
      onRefresh={canRefresh ? () => overview.refresh.mutate() : undefined}
      isRefreshing={overview.refresh.isPending}
      failed={overview.isError || overview.refresh.isError}
    />
  );
}
