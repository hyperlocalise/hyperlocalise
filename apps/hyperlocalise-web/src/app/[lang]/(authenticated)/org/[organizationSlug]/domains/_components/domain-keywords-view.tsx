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
import { KeywordResearch } from "@/packages/domains/researching-keywords/keyword-research";
import type { KeywordResearchApi } from "@/packages/domains/researching-keywords/keyword-research-api";

import { useDomainResearchCatalog } from "./domain-research-context";
import { liveDomainResearchQueryKey } from "./use-live-domain-research";

export function DomainKeywordsView({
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

  const api: KeywordResearchApi | null =
    organizationSlug && isLiveDomainResearchId(linkedDomainId)
      ? {
          expandKeywords: (input, options) =>
            withGoSvcErrorReason(
              domains.expandKeywords(organizationSlug, linkedDomainId, input, options),
            ),
          inspectSerp: (input, options) =>
            withGoSvcErrorReason(
              domains.inspectSerp(organizationSlug, linkedDomainId, input, options),
            ),
          saveKeywords: (input) =>
            withGoSvcErrorReason(domains.saveKeywords(organizationSlug, linkedDomainId, input)),
          trackRanks: (input) =>
            withGoSvcErrorReason(domains.trackRanks(organizationSlug, linkedDomainId, input)),
          reloadResearch: () =>
            queryClient.invalidateQueries({
              queryKey: liveDomainResearchQueryKey(organizationSlug, linkedDomainId),
            }),
        }
      : null;
  return <KeywordResearch catalog={catalog} api={api} />;
}
