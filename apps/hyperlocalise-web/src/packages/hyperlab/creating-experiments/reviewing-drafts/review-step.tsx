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
import { observer } from "mobx-react-lite";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import { Text } from "@/components/ui/typography";
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import type { ComparedVariant } from "@/packages/hyperlab/comparing-packs/compared-packs";
import type { HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import type { HyperlabOtaDistribution } from "@/packages/hyperlab/running-experiments/experiment";
import { formatScheduleRange } from "@/packages/hyperlab/scheduling-experiments/experiment-schedule";
import { HyperlabAllocationBar } from "@/packages/hyperlab/splitting-traffic/allocation-bar";
import { allocationBarMessages } from "@/packages/hyperlab/splitting-traffic/allocation-bar.messages";
import { rolloutToPercent } from "@/packages/hyperlab/splitting-traffic/rollout";
import { audienceSelectorMessages } from "@/packages/hyperlab/building-audiences/audience-selector.messages";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import { comparedVariants } from "../choosing-content/compared-variants";
import type { CreateExperimentStore } from "../create-experiment-store";
import { reviewStepMessages as messages } from "./review-step.messages";

export const ReviewStep = observer(function ReviewStep({
  audiences,
  renderPackComparison,
  store,
  flags,
  distributions,
  issues,
}: {
  audiences: readonly HyperlabAudience[];
  renderPackComparison: (variants: readonly ComparedVariant[]) => ReactNode;
  store: CreateExperimentStore;
  flags: HyperlabFlag[];
  distributions: HyperlabOtaDistribution[];
  issues: ReactNode;
}) {
  const intl = useIntl();
  const audienceName = (id: string) =>
    audiences.find((audience) => audience.id === id)?.name ??
    intl.formatMessage(audienceSelectorMessages.audienceEveryone);
  const hasOwnAudiences =
    !store.audienceId && store.activeVariants.some((variant) => variant.audienceId);
  const { startWall, endWall, schedule } = store;

  return (
    <Rows spacing="3u">
      {issues}
      <Card>
        <CardHeader>
          <CardTitle tagName="h2">{store.name}</CardTitle>
        </CardHeader>
        <CardContent>
          <Rows spacing="2u">
            <DescriptionList>
              <DescriptionItem label={<FormattedMessage {...messages.summaryAudience} />}>
                {hasOwnAudiences ? (
                  <FormattedMessage {...experimentWordsMessages.summaryPerVersion} />
                ) : (
                  audienceName(store.audienceId)
                )}
              </DescriptionItem>
              <DescriptionItem label={<FormattedMessage {...messages.summaryTraffic} />}>
                <FormattedMessage
                  {...allocationBarMessages.percent}
                  values={{ value: rolloutToPercent(store.rolloutPercentage) }}
                />
              </DescriptionItem>
              <DescriptionItem label={<FormattedMessage {...messages.summarySchedule} />}>
                {startWall.iso && endWall.iso
                  ? formatScheduleRange(startWall.iso, endWall.iso, schedule.timezone, intl.locale)
                  : null}
              </DescriptionItem>
            </DescriptionList>
            <HyperlabAllocationBar
              rolloutPercentage={store.rolloutPercentage}
              variants={store.activeVariants}
            />
            <List variant="divided">
              {store.activeVariants.map((variant) => {
                const pack = distributions.find((item) => item.id === variant.distributionId);
                return (
                  <Box
                    tagName="li"
                    key={variant.id}
                    display="flex"
                    flexDirection="column"
                    spacing="0.5u"
                    paddingY="1u"
                    textSize="small"
                  >
                    <Text tagName="span" weight="medium" size="inherit">
                      {variant.key}
                    </Text>
                    <Text tagName="span" tone="subtle" size="inherit">
                      {pack ? (
                        `${pack.name} · ${pack.projectName}`
                      ) : (
                        <FormattedMessage {...experimentWordsMessages.flagOnly} />
                      )}
                      {hasOwnAudiences ? ` · ${audienceName(variant.audienceId)}` : null}
                    </Text>
                    {variant.flags.map((flag) => (
                      <code key={flag.id} className="text-xs wrap-anywhere">
                        {flag.isNew
                          ? flag.newFlagKey
                          : flags.find((item) => item.id === flag.flagId)?.key}
                        {": "}
                        {flag.enabled
                          ? flag.valueText.trim() ||
                            intl.formatMessage(experimentWordsMessages.flagValuePlaceholder)
                          : intl.formatMessage(messages.flagTurnedOff)}
                      </code>
                    ))}
                  </Box>
                );
              })}
            </List>
          </Rows>
        </CardContent>
      </Card>
      {store.kind === "ab"
        ? renderPackComparison(comparedVariants(store.activeVariants, distributions))
        : null}
    </Rows>
  );
});
