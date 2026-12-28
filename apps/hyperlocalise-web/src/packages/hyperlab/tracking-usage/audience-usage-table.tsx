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
import { FormattedMessage, useIntl } from "react-intl";

import { Text } from "@/components/ui/typography";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";
import {
  HyperlabTable,
  HyperlabTableCell,
  HyperlabTableRow,
} from "@/packages/hyperlab/showing-pages/table";

import { ExperimentProjects } from "./experiment-list";
import type { HyperlabUsageExperiment, RenderUsageLink } from "./usage";
import { audienceUsageTableMessages as messages } from "./audience-usage-table.messages";

/** The experiments that use a shared audience, across every project. */
export function AudienceUsageTable({
  renderExperimentLink,
  experiments,
}: {
  renderExperimentLink: RenderUsageLink;
  experiments: readonly HyperlabUsageExperiment[];
}) {
  const intl = useIntl();
  return (
    <HyperlabTable
      headers={[
        <FormattedMessage key="experiment" {...messages.columnExperiment} />,
        <FormattedMessage key="variants" {...messages.columnVariants} />,
        <FormattedMessage key="project" {...messages.columnProject} />,
        <FormattedMessage key="status" {...messages.columnStatus} />,
      ]}
    >
      {experiments.map((experiment) => (
        <HyperlabTableRow key={experiment.id}>
          <HyperlabTableCell>{renderExperimentLink(experiment)}</HyperlabTableCell>
          <HyperlabTableCell>
            {experiment.wholeExperiment ? (
              <FormattedMessage {...messages.wholeExperiment} />
            ) : (
              <Text tagName="span" breakBehavior="word" size="inherit">
                {intl.formatList(
                  experiment.variants.map((variant) => variant.key),
                  { type: "unit" },
                )}
              </Text>
            )}
          </HyperlabTableCell>
          <HyperlabTableCell>
            <ExperimentProjects experiment={experiment} />
          </HyperlabTableCell>
          <HyperlabTableCell>
            <HyperlabStatusBadge experiment={experiment} />
          </HyperlabTableCell>
        </HyperlabTableRow>
      ))}
    </HyperlabTable>
  );
}
