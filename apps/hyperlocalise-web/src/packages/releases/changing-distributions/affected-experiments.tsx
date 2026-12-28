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
import { FlaskIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";
import type { ReleaseLoad } from "@/packages/releases/browsing-distributions/release-load";

import type { DistributionImpact, ExperimentLink } from "./distribution-change";
import { distributionChangeDialogsMessages as messages } from "./distribution-change-dialogs.messages";

/** The experiments whose copy apps read from a distribution, asked before it changes. */
export function AffectedExperiments({
  impact,
  renderExperimentLink,
}: {
  impact: ReleaseLoad<DistributionImpact>;
  renderExperimentLink: (link: ExperimentLink) => ReactNode;
}) {
  const intl = useIntl();
  if (impact.isPending) {
    return (
      <Box aria-busy="true">
        <Skeleton height={10} width="full" />
      </Box>
    );
  }
  if (impact.isError || !impact.data) {
    return (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.impactFailed} />}
        onRetry={() => void impact.refetch()}
      />
    );
  }
  const { experiments } = impact.data;
  return (
    <Box
      tagName="section"
      display="grid"
      spacing="0.5u"
      aria-label={intl.formatMessage(messages.experimentsHeading)}
    >
      <Title tagName="h3" typographyRole="group-title">
        <FormattedMessage {...messages.experimentsHeading} />
      </Title>
      {experiments.length === 0 ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.noExperiments} />
        </TypographyP>
      ) : (
        <ScrollArea maxHeight="medium" frame="outline">
          <Box padding="1.5u">
            <List spacing="1.5u" size="small">
              {experiments.map((experiment) => (
                <ListItem key={experiment.id}>
                  <Row spacing="1u" alignY="start">
                    <FlaskIcon
                      aria-hidden
                      className="mt-0.5 size-4 shrink-0 text-subtle-foreground"
                    />
                    <Rows spacing="0.25u" minWidth="0">
                      <Row
                        spacing="1u"
                        spacingY="0.25u"
                        alignY="center"
                        wrap="wrap"
                        constrainChildren={false}
                        width="auto"
                      >
                        {renderExperimentLink({
                          experimentId: experiment.id,
                          className: "font-medium wrap-anywhere underline-offset-4 hover:underline",
                          children: experiment.name,
                        })}
                        <HyperlabStatusBadge experiment={experiment} />
                      </Row>
                      <Text tagName="span" size="xsmall" tone="subtle" breakBehavior="anywhere">
                        {intl.formatList(experiment.variantKeys, { type: "unit" })}
                      </Text>
                    </Rows>
                  </Row>
                </ListItem>
              ))}
            </List>
          </Box>
        </ScrollArea>
      )}
    </Box>
  );
}
