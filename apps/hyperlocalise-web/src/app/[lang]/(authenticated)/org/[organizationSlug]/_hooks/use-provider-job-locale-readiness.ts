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
import { useQuery } from "@tanstack/react-query";

import type { GoSvcTmsApi } from "@/lib/go-svc/go-svc-tms-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import {
  extractCrowdinLocaleReadinessEntry,
  resolveProviderTaskLanguageId,
} from "../jobs/_components/provider-tms-job-display";

export const providerJobLocaleReadinessQueryKey = (
  organizationSlug: string,
  providerKind: string,
  projectId: string,
  languageId: string,
) =>
  ["provider-job-locale-readiness", organizationSlug, providerKind, projectId, languageId] as const;

export async function fetchProviderJobLocaleReadiness(
  tmsApi: GoSvcTmsApi,
  organizationSlug: string,
  projectId: string,
  languageId: string,
) {
  const body = await tmsApi.getLocaleReadiness(organizationSlug, projectId, languageId);
  return extractCrowdinLocaleReadinessEntry(body.localeReadiness, languageId);
}

export function useProviderJobLocaleReadiness(input: {
  organizationSlug: string;
  projectId: string | null | undefined;
  providerKind: string | null | undefined;
  providerPayload: Record<string, unknown> | null | undefined;
  enabled?: boolean;
}) {
  const { client: goSvcClient } = useGoSvcClient();
  const supportsLazyReadiness =
    input.providerKind === "crowdin" || input.providerKind === "lokalise";
  const languageId = resolveProviderTaskLanguageId(
    input.providerKind,
    input.providerPayload ?? null,
  );
  const projectId = input.projectId?.trim() ?? "";
  const enabled =
    (input.enabled ?? true) && supportsLazyReadiness && projectId.length > 0 && Boolean(languageId);

  return useQuery({
    queryKey: providerJobLocaleReadinessQueryKey(
      input.organizationSlug,
      input.providerKind ?? "unknown",
      projectId,
      languageId ?? "",
    ),
    enabled,
    queryFn: () =>
      fetchProviderJobLocaleReadiness(
        goSvcClient.tms,
        input.organizationSlug,
        projectId,
        languageId!,
      ),
    staleTime: 60_000,
  });
}
