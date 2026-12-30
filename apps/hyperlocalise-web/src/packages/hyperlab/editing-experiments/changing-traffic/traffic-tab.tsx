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
import { FieldError } from "@/components/ui/field";
import { Rows } from "@/components/ui/layout/rows";
import { OptionInput, OptionRow } from "@/components/ui/option-row";
import { Section } from "@/components/ui/section";
import { TypographyP } from "@/components/ui/typography";
import { useHasTried } from "@/components/ui/use-form-mistakes";
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import { HyperlabAudienceSelector } from "@/packages/hyperlab/building-audiences/audience-selector";
import type {
  HyperlabExperiment,
  HyperlabVariant,
} from "@/packages/hyperlab/running-experiments/experiment";
import type { HyperlabExperimentStore } from "@/packages/hyperlab/running-experiments/experiment-store";
import { HyperlabScheduleFields } from "@/packages/hyperlab/scheduling-experiments/schedule-fields";
import {
  equalVariantRollouts,
  rolloutToPercent,
} from "@/packages/hyperlab/splitting-traffic/rollout";
import { HyperlabRolloutControl } from "@/packages/hyperlab/splitting-traffic/rollout-control";
import { experimentWordsMessages } from "@/packages/hyperlab/running-experiments/experiment-words.messages";

import { trafficTabMessages as messages } from "./traffic-tab.messages";

const FULL_ROLLOUT = 10_000;

export const HyperlabTrafficTab = observer(function HyperlabTrafficTab({
  store,
  audiences,
  renderAudienceLink,
  experiment,
  variants,
  canEdit,
}: {
  /** The unsaved changes of the page. */
  store: HyperlabExperimentStore;
  audiences: readonly HyperlabAudience[];
  renderAudienceLink: (audienceId: string) => ReactElement;
  experiment: HyperlabExperiment;
  variants: HyperlabVariant[];
  canEdit: boolean;
}) {
  const intl = useIntl();
  const hasTried = useHasTried();
  const isSplitWrong = hasTried && store.splitDirty && store.splitTotal !== FULL_ROLLOUT;
  const nameLabel = intl.formatMessage(experimentWordsMessages.experimentNameLabel);

  function splitEvenly() {
    const shares = equalVariantRollouts(variants.length);
    variants.forEach((variant, index) => store.setVariantSplit(variant.id, shares[index] ?? 0));
  }

  return (
    <Rows spacing="4u">
      <Section title={<FormattedMessage {...messages.detailsCardTitle} />}>
        <Rows spacing="1u">
          <OptionRow label={nameLabel} unsaved={store.changed.has("name")}>
            <OptionInput
              label={nameLabel}
              width="full"
              value={store.name}
              maxLength={255}
              required={intl.formatMessage(messages.nameMissing)}
              onValueChange={(name) => store.setName(name)}
            />
          </OptionRow>
          <HyperlabScheduleFields
            value={store.detailsDraft}
            unsaved={{
              start: store.changed.has("start"),
              end: store.changed.has("end"),
              timezone: store.changed.has("timezone"),
            }}
            onChange={(patch) => store.patchSchedule(patch)}
          />
        </Rows>
      </Section>

      <Section title={<FormattedMessage {...experimentWordsMessages.rolloutTitle} />}>
        <Rows spacing="1u">
          <HyperlabAudienceSelector
            audiences={audiences}
            renderAudienceLink={renderAudienceLink}
            value={store.audienceId}
            unsaved={store.changed.has("audience")}
            onChange={(value) => store.setAudienceId(value)}
            help={<FormattedMessage {...experimentWordsMessages.audienceRolloutHint} />}
          />
          <HyperlabRolloutControl
            id="hyperlab-experiment-rollout"
            value={store.rolloutPercentage}
            unsaved={store.changed.has("rollout")}
            onChange={(value) => store.setRolloutPercentage(value)}
            help={<FormattedMessage {...experimentWordsMessages.rolloutHint} />}
          />
        </Rows>
      </Section>

      {experiment.kind === "ab" && variants.length > 0 ? (
        <Section
          title={<FormattedMessage {...experimentWordsMessages.variantSplitTitle} />}
          actions={
            canEdit ? (
              <Button type="button" variant="outline" size="sm" onClick={splitEvenly}>
                <FormattedMessage {...experimentWordsMessages.splitEvenly} />
              </Button>
            ) : null
          }
        >
          <Rows spacing="1u">
            {variants.map((variant) => (
              <HyperlabRolloutControl
                key={variant.id}
                id={`hyperlab-variant-split-${variant.id}`}
                value={store.variantSplits[variant.id] ?? variant.rolloutPercentage}
                onChange={(next) => store.setVariantSplit(variant.id, next)}
                label={variant.key}
                unsaved={store.changed.has(`share:${variant.id}`)}
                invalid={isSplitWrong}
              />
            ))}
            <TypographyP
              size="small"
              tone={store.splitTotal === FULL_ROLLOUT ? "subtle" : "content"}
            >
              <FormattedMessage
                {...experimentWordsMessages.allocated}
                values={{ value: rolloutToPercent(store.splitTotal) }}
              />
            </TypographyP>
            {isSplitWrong ? (
              <FieldError>
                <FormattedMessage {...messages.splitWrong} />
              </FieldError>
            ) : null}
          </Rows>
        </Section>
      ) : null}

      {/* A variant's own audience wins over the shared one, so one saved earlier still shows. */}
      {experiment.kind === "ab" &&
      (!store.savedRollout.audienceId || variants.some((variant) => variant.audienceId)) ? (
        <Section
          title={<FormattedMessage {...experimentWordsMessages.variantAudienceTitle} />}
          description={<FormattedMessage {...experimentWordsMessages.variantAudienceHint} />}
        >
          <Rows spacing="1u">
            {variants.map((variant) => (
              <HyperlabAudienceSelector
                key={variant.id}
                label={variant.key}
                audiences={audiences}
                renderAudienceLink={renderAudienceLink}
                value={store.variantAudience(variant)}
                unsaved={store.changed.has(`audience:${variant.id}`)}
                onChange={(value) => store.setVariantAudience(variant.id, value)}
              />
            ))}
          </Rows>
        </Section>
      ) : null}
    </Rows>
  );
});
