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
import { FormattedMessage } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";
import type { ReleaseLoad } from "@/packages/releases/browsing-distributions/release-load";
import type {
  DistributionImpact,
  ExperimentLink,
} from "@/packages/releases/changing-distributions/distribution-change";
import { distributionChangeDialogsMessages } from "@/packages/releases/changing-distributions/distribution-change-dialogs.messages";

import { distributionDetailMessages } from "./distribution-detail.messages";
import { DetailSection } from "./showing-overview/detail-section";

/** The experiments that read a distribution. Shows nothing when there are none. */
export function LinkedExperiments({
  impact,
  renderExperimentLink,
}: {
  impact: ReleaseLoad<DistributionImpact>;
  renderExperimentLink: (link: ExperimentLink) => ReactNode;
}) {
  if (impact.isError) {
    return (
      <DetailSection title={distributionDetailMessages.experiments}>
        <LoadError
          size="compact"
          title={<FormattedMessage {...distributionChangeDialogsMessages.impactFailed} />}
          onRetry={() => void impact.refetch()}
        />
      </DetailSection>
    );
  }
  const experiments = impact.data?.experiments ?? [];
  if (experiments.length === 0) {
    return null;
  }
  return (
    <DetailSection title={distributionDetailMessages.experiments}>
      <List variant="divided" density="compact" frame="outline" size="small">
        {experiments.map((experiment) => (
          <ListItem key={experiment.id}>
            <Row spacing="1u" alignX="spaceBetween" alignY="center">
              {renderExperimentLink({
                experimentId: experiment.id,
                className: "min-w-0 truncate font-medium underline-offset-4 hover:underline",
                children: experiment.name,
              })}
              <HyperlabStatusBadge experiment={experiment} />
            </Row>
          </ListItem>
        ))}
      </List>
    </DetailSection>
  );
}
