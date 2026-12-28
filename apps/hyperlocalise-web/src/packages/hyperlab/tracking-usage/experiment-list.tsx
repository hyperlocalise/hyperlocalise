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
import { FlaskIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { ProjectsIcon } from "@/components/ui/app-icons";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";

import type { HyperlabUsageExperiment, RenderUsageLink } from "./usage";
import { experimentListMessages as messages } from "./experiment-list.messages";

export function ExperimentProjects({ experiment }: { experiment: HyperlabUsageExperiment }) {
  const intl = useIntl();
  const names = [
    ...experiment.projects.map((project) => project.name),
    ...(experiment.hiddenProjectCount > 0
      ? [intl.formatMessage(messages.hiddenProjects, { count: experiment.hiddenProjectCount })]
      : []),
  ];
  return names.length > 0
    ? intl.formatList(names, { type: "unit" })
    : intl.formatMessage(messages.noProject);
}

/** Experiments in a dialog, each with its state, the variants it is about, and its projects. */
export function ExperimentList({
  renderExperimentLink,
  experiments,
}: {
  renderExperimentLink: RenderUsageLink;
  experiments: readonly HyperlabUsageExperiment[];
}) {
  const intl = useIntl();
  return (
    <List spacing="1.5u" size="small">
      {experiments.map((experiment) => {
        const variants = experiment.wholeExperiment
          ? []
          : experiment.variants.map((variant) => variant.key);
        return (
          <ListItem key={experiment.id}>
            <Row spacing="1u" alignY="start">
              <FlaskIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-subtle-foreground" />
              <Rows spacing="0.25u" minWidth="0">
                <Row
                  spacing="1u"
                  spacingY="0.25u"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  width="auto"
                >
                  {renderExperimentLink(experiment)}
                  <HyperlabStatusBadge experiment={experiment} />
                </Row>
                {variants.length > 0 ? (
                  <Text tagName="span" size="xsmall" tone="subtle" breakBehavior="anywhere">
                    {intl.formatList(variants, { type: "unit" })}
                  </Text>
                ) : null}
                <Row spacing="0.5u" alignY="start">
                  <ProjectsIcon
                    aria-hidden
                    className="mt-px size-3.5 shrink-0 text-subtle-foreground"
                  />
                  <Text tagName="span" size="xsmall" tone="subtle" breakBehavior="anywhere">
                    <ExperimentProjects experiment={experiment} />
                  </Text>
                </Row>
              </Rows>
            </Row>
          </ListItem>
        );
      })}
    </List>
  );
}
