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
import { useIntl } from "react-intl";

import { apiClient } from "@/lib/api-client-instance";
import {
  type Distribution,
  type DistributionBranch,
  type DistributionDestination,
  type DistributionFile,
} from "@/packages/releases/browsing-distributions/distribution";
import { distributionsMessages as messages } from "@/packages/releases/browsing-distributions/distributions.messages";
import {
  type DistributionImpact,
  DistributionRefusal,
} from "@/packages/releases/changing-distributions/distribution-change";

export type OtaDistributionsData = {
  distributions: Distribution[];
  files: DistributionFile[];
  branches: DistributionBranch[];
  locales: string[];
  destinations: DistributionDestination[];
  /** Where the hosted CDN serves files from, to preview a move to it. */
  hostedPublicBaseUrl: string | null;
};

export type DistributionsScope = { organizationSlug: string; projectId: string };

/** A load failure the page can tell apart: 403 shows access denied instead of a retry. */
export class ReleasesLoadFailure extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ReleasesLoadFailure";
  }
}

export function isReleasesAccessDenied(error: unknown) {
  return error instanceof ReleasesLoadFailure && error.status === 403;
}

/** A refused request: `code` is the route's stable error code. */
export class DistributionRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
    readonly details: unknown,
  ) {
    super(message);
    this.name = "DistributionRequestError";
  }
}

/** Tells a package that the server refused, so that it can say that nothing changed. */
export async function withRefusal<T>(change: Promise<T>): Promise<T> {
  try {
    return await change;
  } catch (error) {
    throw error instanceof DistributionRequestError
      ? new DistributionRefusal(error.message)
      : error;
  }
}

export function distributionsApi() {
  return apiClient.api.orgs[":organizationSlug"].projects[":projectId"]["ota-distributions"];
}

export function otaDistributionsQueryKey(organizationSlug: string, projectId: string) {
  return ["ota-distributions", organizationSlug, projectId];
}

/** The response, or a `DistributionRequestError` with the route's own message. */
export async function requireOk<T extends Response>(response: T, fallback: string): Promise<T> {
  if (response.ok) {
    return response;
  }
  const body = (await response.json().catch(() => null)) as {
    error?: unknown;
    message?: unknown;
    details?: unknown;
  } | null;
  throw new DistributionRequestError(
    typeof body?.message === "string" ? body.message : fallback,
    response.status,
    typeof body?.error === "string" ? body.error : null,
    body?.details,
  );
}

export function useOtaDistributionsQuery(organizationSlug: string, projectId: string) {
  const intl = useIntl();
  return useQuery({
    queryKey: otaDistributionsQueryKey(organizationSlug, projectId),
    retry: (failureCount, error) => !isReleasesAccessDenied(error) && failureCount < 2,
    queryFn: async (): Promise<OtaDistributionsData> => {
      const response = await distributionsApi().$get({
        param: { organizationSlug, projectId },
      });
      if (!response.ok) {
        throw new ReleasesLoadFailure(intl.formatMessage(messages.loadFailed), response.status);
      }
      const body = (await response.json()) as Partial<OtaDistributionsData>;
      return {
        distributions: body.distributions ?? [],
        files: body.files ?? [],
        branches: body.branches ?? [],
        locales: body.locales ?? [],
        destinations: body.destinations ?? [],
        hostedPublicBaseUrl: body.hostedPublicBaseUrl ?? null,
      };
    },
  });
}

/** What a move, rotation or revoke would reach. Read fresh each time a dialog opens. */
export function useDistributionImpactQuery(scope: DistributionsScope, distributionId: string) {
  const intl = useIntl();
  return useQuery({
    queryKey: ["ota-distribution-impact", scope.organizationSlug, scope.projectId, distributionId],
    staleTime: 0,
    queryFn: async (): Promise<DistributionImpact> => {
      const response = await requireOk(
        await distributionsApi()[":distributionId"].impact.$get({
          param: { ...scope, distributionId },
        }),
        intl.formatMessage(messages.actionFailed),
      );
      return ((await response.json()) as { impact: DistributionImpact }).impact;
    },
  });
}
