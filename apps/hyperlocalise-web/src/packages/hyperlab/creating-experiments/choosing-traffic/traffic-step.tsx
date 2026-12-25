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
import type { ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import { HyperlabAudienceSelector } from "@/packages/hyperlab/building-audiences/audience-selector";
import { HyperlabScheduleFields } from "@/packages/hyperlab/scheduling-experiments/schedule-fields";
import { rolloutToPercent } from "@/packages/hyperlab/splitting-traffic/rollout";
import { HyperlabRolloutControl } from "@/packages/hyperlab/splitting-traffic/rollout-control";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import type { CreateExperimentStore } from "../create-experiment-store";
import { DraftProblem } from "../explaining-problems/draft-problem";

export const TrafficStep = observer(function TrafficStep({
  store,
  audiences,
  renderAudienceLink,
}: {
  store: CreateExperimentStore;
  audiences: readonly HyperlabAudience[];
  renderAudienceLink: (audienceId: string) => ReactElement;
}) {
  const intl = useIntl();
  const splitProblem = store.problemFor(null, ["split_total"]);
  return (
    <Rows spacing="4u">
      <Rows spacing="2u">
        <HyperlabAudienceSelector
          audiences={audiences}
          renderAudienceLink={renderAudienceLink}
          value={store.audienceId}
          onChange={(value) => store.setAudienceId(value)}
          hint={intl.formatMessage(experimentWordsMessages.audienceRolloutHint)}
        />
        <HyperlabRolloutControl
          id="hyperlab-new-rollout"
          value={store.rolloutPercentage}
          onChange={(value) => store.setRolloutPercentage(value)}
        />
      </Rows>
      {store.kind === "ab" ? (
        <Rows spacing="2u">
          <Row spacing="1u" align="spaceBetween" alignY="center">
            <TypographyP weight="medium">
              <FormattedMessage {...experimentWordsMessages.variantSplitTitle} />
            </TypographyP>
            <Button type="button" variant="outline" size="sm" onClick={() => store.splitEvenly()}>
              <FormattedMessage {...experimentWordsMessages.splitEvenly} />
            </Button>
          </Row>
          {store.variants.map((variant) => (
            <Rows key={variant.id} spacing="1u">
              <HyperlabRolloutControl
                id={`${variant.id}-share`}
                label={variant.key}
                value={variant.rolloutPercentage}
                onChange={(rolloutPercentage) =>
                  store.patchVariant(variant.id, { rolloutPercentage })
                }
              />
              {store.audienceId ? null : (
                <HyperlabAudienceSelector
                  audiences={audiences}
                  renderAudienceLink={renderAudienceLink}
                  value={variant.audienceId}
                  onChange={(audienceId) => store.patchVariant(variant.id, { audienceId })}
                  hint={intl.formatMessage(experimentWordsMessages.variantAudienceHint)}
                />
              )}
            </Rows>
          ))}
          <TypographyP size="small" tone={store.splitTotal === 10_000 ? "subtle" : "critical"}>
            <FormattedMessage
              {...experimentWordsMessages.allocated}
              values={{ value: rolloutToPercent(store.splitTotal) }}
            />
          </TypographyP>
          <DraftProblem code={splitProblem} />
        </Rows>
      ) : null}
      <Rows spacing="1u">
        <HyperlabScheduleFields
          value={store.schedule}
          onChange={(patch) => store.patchSchedule(patch)}
        />
        <DraftProblem code={store.problemFor(null, ["schedule_invalid"])} />
      </Rows>
    </Rows>
  );
});
