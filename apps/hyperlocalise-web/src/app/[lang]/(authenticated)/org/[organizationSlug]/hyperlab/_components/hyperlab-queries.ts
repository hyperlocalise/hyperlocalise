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
import { hashKey, useQuery, type QueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type {
  HyperlabAudienceListItem,
  HyperlabFlagListItem,
} from "@/packages/hyperlab/browsing-library/library-item";
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import type { HyperlabAudienceSource } from "@/packages/hyperlab/building-audiences/audience-store";
import type {
  HyperlabExperimentListItem,
  HyperlabOtaDistribution,
  HyperlabReadiness,
} from "@/packages/hyperlab/running-experiments/experiment";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { loadErrorMessages } from "@/packages/hyperlab/showing-pages/load-error.messages";

import { hyperlabQueryKeys, readHyperlabJson, useHyperlabClient } from "./hyperlab-api";

/** A query as the pages in the packages take it. */
export function loadedFrom<T>(query: {
  data: T | undefined;
  isPending: boolean;
  error: Error | null;
  refetch: () => unknown;
}): Loaded<T> {
  return {
    data: query.data,
    isPending: query.isPending,
    error: query.error,
    onRetry: () => void query.refetch(),
  };
}

/** Publishing or revoking a distribution elsewhere changes these, and they decide what may start. */
const ALWAYS_FRESH = { staleTime: 0, refetchOnWindowFocus: true } as const;

export function useHyperlabExperimentsQuery(organizationSlug: string) {
  const intl = useIntl();
  const client = useHyperlabClient();
  return useQuery({
    queryKey: hyperlabQueryKeys.experiments(organizationSlug),
    queryFn: async () => {
      const response = await client.experiments.$get({ param: { organizationSlug } });
      const body = await readHyperlabJson<{ experiments: HyperlabExperimentListItem[] }>(
        response,
        intl.formatMessage(loadErrorMessages.loadError),
      );
      return body.experiments;
    },
  });
}

export function useHyperlabFlagsQuery(organizationSlug: string) {
  const intl = useIntl();
  const client = useHyperlabClient();
  return useQuery({
    queryKey: hyperlabQueryKeys.flags(organizationSlug),
    queryFn: async () => {
      const response = await client.flags.$get({ param: { organizationSlug } });
      const body = await readHyperlabJson<{ flags: HyperlabFlagListItem[] }>(
        response,
        intl.formatMessage(loadErrorMessages.loadError),
      );
      return body.flags;
    },
  });
}

/** Distributions that can be linked to a variant: every one in the workspace not revoked. */
export function useHyperlabDistributionsQuery(organizationSlug: string) {
  const intl = useIntl();
  const client = useHyperlabClient();
  return useQuery({
    queryKey: hyperlabQueryKeys.otaDistributions(organizationSlug),
    ...ALWAYS_FRESH,
    queryFn: async () => {
      const response = await client["ota-distributions"].$get({ param: { organizationSlug } });
      const body = await readHyperlabJson<{ distributions: HyperlabOtaDistribution[] }>(
        response,
        intl.formatMessage(loadErrorMessages.loadError),
      );
      return body.distributions;
    },
  });
}

export function useHyperlabReadinessQuery(organizationSlug: string, experimentId: string) {
  const intl = useIntl();
  const client = useHyperlabClient();
  return useQuery({
    queryKey: hyperlabQueryKeys.readiness(organizationSlug, experimentId),
    ...ALWAYS_FRESH,
    queryFn: async () => {
      const response = await client.experiments[":experimentId"].readiness.$get({
        param: { organizationSlug, experimentId },
      });
      const body = await readHyperlabJson<{ readiness: HyperlabReadiness }>(
        response,
        intl.formatMessage(loadErrorMessages.loadError),
      );
      return body.readiness;
    },
  });
}

export function useHyperlabAudiencesQuery(organizationSlug: string) {
  const intl = useIntl();
  const client = useHyperlabClient();
  return useQuery({
    queryKey: hyperlabQueryKeys.audiences(organizationSlug),
    queryFn: async () => {
      const response = await client.audiences.$get({ param: { organizationSlug } });
      const body = await readHyperlabJson<{ audiences: HyperlabAudienceListItem[] }>(
        response,
        intl.formatMessage(loadErrorMessages.loadError),
      );
      return body.audiences;
    },
  });
}

/** Exposes one cached audience to its editor's store. */
export function createHyperlabAudienceQuerySource(
  queryClient: QueryClient,
  scope: { organizationSlug: string; audienceId: string },
): HyperlabAudienceSource {
  const queryKey = hyperlabQueryKeys.audience(scope.organizationSlug, scope.audienceId);
  const queryHash = hashKey(queryKey);
  const get = () => queryClient.getQueryData<{ audience: HyperlabAudience }>(queryKey)?.audience;
  return {
    get,
    subscribe: (listener) =>
      queryClient.getQueryCache().subscribe((event) => {
        const audience =
          event.type === "updated" && event.query.queryHash === queryHash ? get() : undefined;
        if (audience) {
          listener(audience);
        }
      }),
  };
}
