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
import type { ReactElement, ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import { useHasTried, useRequired } from "@/components/ui/use-form-mistakes";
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

function SettingsCard({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle tagName="h2">{title}</CardTitle>
      </CardHeader>
      <CardContent spacing="2u">{children}</CardContent>
    </Card>
  );
}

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
  const missingName = useRequired(store.name, intl.formatMessage(messages.nameMissing));

  function splitEvenly() {
    const shares = equalVariantRollouts(variants.length);
    variants.forEach((variant, index) => store.setVariantSplit(variant.id, shares[index] ?? 0));
  }

  return (
    <Rows spacing="2u">
      <SettingsCard title={<FormattedMessage {...messages.detailsCardTitle} />}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="hyperlab-experiment-name" unsaved={store.changed.has("name")}>
              <FormattedMessage {...experimentWordsMessages.experimentNameLabel} />
            </FieldLabel>
            <Input
              id="hyperlab-experiment-name"
              value={store.name}
              maxLength={255}
              onChange={(event) => store.setName(event.target.value)}
            />
            <FieldError>{missingName}</FieldError>
          </Field>
          <HyperlabScheduleFields
            value={store.detailsDraft}
            unsaved={{
              start: store.changed.has("start"),
              end: store.changed.has("end"),
              timezone: store.changed.has("timezone"),
            }}
            onChange={(patch) => store.patchSchedule(patch)}
          />
        </FieldGroup>
      </SettingsCard>

      <SettingsCard title={<FormattedMessage {...messages.rolloutCardTitle} />}>
        <Rows spacing="2u">
          <HyperlabAudienceSelector
            audiences={audiences}
            renderAudienceLink={renderAudienceLink}
            value={store.audienceId}
            unsaved={store.changed.has("audience")}
            onChange={(value) => store.setAudienceId(value)}
            hint={intl.formatMessage(experimentWordsMessages.audienceRolloutHint)}
          />
          <HyperlabRolloutControl
            id="hyperlab-experiment-rollout"
            value={store.rolloutPercentage}
            unsaved={store.changed.has("rollout")}
            onChange={(value) => store.setRolloutPercentage(value)}
          />
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.rolloutHint} />
          </TypographyP>
        </Rows>
      </SettingsCard>

      {experiment.kind === "ab" && variants.length > 0 ? (
        <SettingsCard title={<FormattedMessage {...experimentWordsMessages.variantSplitTitle} />}>
          <Rows spacing="2u">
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
            <Row spacing="1u" align="spaceBetween" alignY="center">
              <TypographyP
                size="small"
                tone={store.splitTotal === FULL_ROLLOUT ? "subtle" : "content"}
              >
                <FormattedMessage
                  {...experimentWordsMessages.allocated}
                  values={{ value: rolloutToPercent(store.splitTotal) }}
                />
              </TypographyP>
              {canEdit ? (
                <Button type="button" variant="outline" size="sm" onClick={splitEvenly}>
                  <FormattedMessage {...experimentWordsMessages.splitEvenly} />
                </Button>
              ) : null}
            </Row>
            {isSplitWrong ? (
              <FieldError>
                <FormattedMessage {...messages.splitWrong} />
              </FieldError>
            ) : null}
          </Rows>
        </SettingsCard>
      ) : null}

      {/* A variant's own audience wins over the shared one, so one saved earlier still shows. */}
      {experiment.kind === "ab" &&
      (!store.savedRollout.audienceId || variants.some((variant) => variant.audienceId)) ? (
        <Card>
          <CardHeader>
            <CardTitle tagName="h2">
              <FormattedMessage {...experimentWordsMessages.summaryPerVersion} />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Rows spacing="2u">
              {variants.map((variant) => (
                <VariantAudience
                  key={variant.id}
                  store={store}
                  audiences={audiences}
                  renderAudienceLink={renderAudienceLink}
                  variant={variant}
                />
              ))}
            </Rows>
          </CardContent>
        </Card>
      ) : null}
    </Rows>
  );
});

const VariantAudience = observer(function VariantAudience({
  store,
  audiences,
  renderAudienceLink,
  variant,
}: {
  /** The unsaved changes of the page. */
  store: HyperlabExperimentStore;
  audiences: readonly HyperlabAudience[];
  renderAudienceLink: (audienceId: string) => ReactElement;
  variant: HyperlabVariant;
}) {
  const intl = useIntl();
  return (
    <Rows spacing="1u">
      <TypographyP size="small" weight="medium">
        {variant.key}
      </TypographyP>
      <HyperlabAudienceSelector
        audiences={audiences}
        renderAudienceLink={renderAudienceLink}
        value={store.variantAudience(variant)}
        unsaved={store.changed.has(`audience:${variant.id}`)}
        onChange={(value) => store.setVariantAudience(variant.id, value)}
        hint={intl.formatMessage(experimentWordsMessages.variantAudienceHint)}
      />
    </Rows>
  );
});
