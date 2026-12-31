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
"use client";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { buildHyperlabKeysPath, buildHyperlabPath } from "@/components/app-shell/navigation-config";
import type { OtaAccessCheck, OtaIntegration } from "@/lib/ota/integration";
import type { Distribution } from "@/packages/releases/browsing-distributions/distribution";
import { DistributionIntegration } from "@/packages/releases/connecting-apps/distribution-integration";
import { distributionIntegrationMessages as messages } from "@/packages/releases/connecting-apps/distribution-integration.messages";

import { storageSettingsPath } from "../../../../settings/_components/cdn-destination-paths";
import { distributionsApi, requireOk, type DistributionsScope } from "./distributions-api";

/** How an app reads this distribution, loaded once it is live. */
export function WorkspaceDistributionIntegration({
  scope,
  distribution,
  onReview,
}: {
  scope: DistributionsScope;
  distribution: Distribution;
  onReview: () => void;
}) {
  const intl = useIntl();
  const { organizationSlug } = scope;
  const isLive = distribution.manifestUrl !== null;
  const query = useQuery({
    // A release, a move or a rotation changes the addresses, so each has its own entry.
    queryKey: [
      "ota-distribution-integration",
      organizationSlug,
      scope.projectId,
      distribution.id,
      distribution.manifestUrl,
      distribution.latestRelease?.releasedAt ?? null,
    ],
    enabled: isLive,
    queryFn: async (): Promise<OtaIntegration | null> => {
      const response = await requireOk(
        await distributionsApi()[":distributionId"].integration.$get({
          param: { ...scope, distributionId: distribution.id },
        }),
        intl.formatMessage(messages.loadFailed),
      );
      return ((await response.json()) as { integration: OtaIntegration | null }).integration;
    },
  });

  return (
    <DistributionIntegration
      integration={{
        data: query.data,
        isPending: isLive && query.isPending,
        isError: query.isError,
        error: query.error,
        refetch: query.refetch,
      }}
      isRevoked={distribution.revokedAt !== null}
      branchName={distribution.branchName}
      links={{
        hyperlabKeys: <OrgNavLink href={buildHyperlabKeysPath(organizationSlug)} />,
        hyperlabFlags: <OrgNavLink href={buildHyperlabPath(organizationSlug, "flags")} />,
        storage: (
          <OrgNavLink
            href={storageSettingsPath(organizationSlug, {
              destination: distribution.destinationId ?? undefined,
            })}
          />
        ),
      }}
      onReview={onReview}
      onTestAccess={async (locale) => {
        const response = await requireOk(
          await distributionsApi()[":distributionId"]["access-check"][":locale"].$get({
            param: { ...scope, distributionId: distribution.id, locale },
          }),
          intl.formatMessage(messages.accessFailed),
        );
        return ((await response.json()) as { check: OtaAccessCheck }).check.results;
      }}
    />
  );
}
