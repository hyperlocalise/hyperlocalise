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

import type { ReactNode } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl } from "react-intl";

import { buildHyperlabPath } from "@/components/app-shell/navigation-config";
import type {
  Distribution,
  DistributionDestination,
} from "@/packages/releases/browsing-distributions/distribution";
import { distributionsMessages as messages } from "@/packages/releases/browsing-distributions/distributions.messages";
import {
  DistributionRefusal,
  type ChangedDistribution,
  type ExperimentLink,
  type MovedDistribution,
} from "@/packages/releases/changing-distributions/distribution-change";
import {
  MoveDistributionDialog,
  RevokeDistributionDialog,
  RotateHashDialog,
} from "@/packages/releases/changing-distributions/distribution-change-dialogs";
import type { DistributionChange } from "@/packages/releases/viewing-distributions/distribution-detail";

import {
  DistributionRequestError,
  distributionsApi,
  requireOk,
  useDistributionImpactQuery,
  type DistributionsScope,
} from "./distributions-api";

/**
 * Server errors sent after the change was rolled back or never started. Any other 5xx, such as a
 * gateway timeout, can arrive after the change landed.
 */
const NOT_CHANGED_CODES: ReadonlySet<string | null> = new Set([
  "publish_failed",
  "move_copy_failed",
  "destination_credentials_invalid",
  "hosted_cdn_not_configured",
  "hash_collision",
]);

function changeError(error: unknown) {
  if (!(error instanceof DistributionRequestError)) {
    return error;
  }
  if (error.code === "hash_already_rotated") {
    return new DistributionRefusal(error.message, "outdated");
  }
  return error.status >= 500 && !NOT_CHANGED_CODES.has(error.code)
    ? error
    : new DistributionRefusal(error.message);
}

export function experimentLink(organizationSlug: string) {
  return function ExperimentPageLink({ experimentId, className, children }: ExperimentLink) {
    return (
      <OrgNavLink
        className={className}
        href={buildHyperlabPath(organizationSlug, `experiments/${experimentId}`)}
      >
        {children}
      </OrgNavLink>
    );
  };
}

/** Loads what a change would reach, afresh each time something asks for it. */
export function WithDistributionImpact({
  scope,
  distributionId,
  children,
}: {
  scope: DistributionsScope;
  distributionId: string;
  children: (impact: ReturnType<typeof useDistributionImpactQuery>) => ReactNode;
}) {
  return children(useDistributionImpactQuery(scope, distributionId));
}

/** Moves, rotates or revokes a distribution. Mount it when it opens. */
export function WorkspaceDistributionChangeDialog({
  change,
  scope,
  distribution,
  destinations,
  hostedPublicBaseUrl,
  onClose,
  onChanged,
}: {
  change: DistributionChange;
  scope: DistributionsScope;
  distribution: Distribution;
  destinations: DistributionDestination[];
  hostedPublicBaseUrl: string | null;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const intl = useIntl();
  const impact = useDistributionImpactQuery(scope, distribution.id);
  const api = distributionsApi()[":distributionId"];
  const param = { ...scope, distributionId: distribution.id };

  /** The answer of the server, or why it changed nothing. */
  async function answer<T>(request: Promise<Response>): Promise<T> {
    try {
      const response = await requireOk(await request, intl.formatMessage(messages.actionFailed));
      return (await response.json()) as T;
    } catch (error) {
      throw changeError(error);
    }
  }

  const props = {
    distribution,
    impact,
    renderExperimentLink: experimentLink(scope.organizationSlug),
    onClose,
    onChanged,
  };
  switch (change) {
    case "rotate":
      return (
        <RotateHashDialog
          {...props}
          onRotate={({ publicHash }) =>
            answer<ChangedDistribution>(
              api.rotate.$post({ param, json: { expectedHash: publicHash } }),
            )
          }
        />
      );
    case "revoke":
      return (
        <RevokeDistributionDialog
          {...props}
          onRevoke={() => answer<ChangedDistribution>(api.revoke.$post({ param }))}
        />
      );
    case "move":
      return (
        <MoveDistributionDialog
          {...props}
          destinations={destinations}
          hostedPublicBaseUrl={hostedPublicBaseUrl}
          onMove={(destinationId) =>
            answer<MovedDistribution>(
              api.move.$post({
                param,
                json: { destinationId, releaseId: impact.data?.live?.receipt.releaseId },
              }),
            )
          }
        />
      );
  }
}
