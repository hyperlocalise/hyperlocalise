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
import { useQueryClient } from "@tanstack/react-query";

import { isLiveDomainResearchId } from "@/lib/domains/research-prototype";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { KeywordRanks } from "@/packages/domains/researching-keywords/keyword-ranks";

import { useDomainResearchCatalog } from "./domain-research-context";
import { liveDomainResearchQueryKey } from "./use-live-domain-research";

export function DomainRanksView({
  linkedDomainId,
  organizationSlug,
}: {
  linkedDomainId: string;
  organizationSlug?: string;
}) {
  const queryClient = useQueryClient();
  const {
    client: { domains },
  } = useGoSvcClient();
  const catalog = useDomainResearchCatalog(linkedDomainId);
  if (!catalog) return null;
  if (!organizationSlug || !isLiveDomainResearchId(linkedDomainId)) {
    return <KeywordRanks ranks={catalog.ranks} onAdd={async () => {}} />;
  }

  const reloadResearch = () =>
    queryClient.invalidateQueries({
      queryKey: liveDomainResearchQueryKey(organizationSlug, linkedDomainId),
    });
  return (
    <KeywordRanks
      ranks={catalog.ranks}
      onAdd={async (keywords) => {
        await withGoSvcErrorReason(
          domains.trackRanks(organizationSlug, linkedDomainId, {
            marketId: catalog.market.id,
            keywords: keywords.map((keyword) => ({ keyword })),
          }),
        );
        await reloadResearch();
      }}
      onRefresh={async () => {
        await withGoSvcErrorReason(domains.refreshRanks(organizationSlug, linkedDomainId));
        await reloadResearch();
      }}
    />
  );
}
