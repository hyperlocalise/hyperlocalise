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
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useDoneMark, type DoneMarkState } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import { HyperlabAudienceSelector } from "@/packages/hyperlab/building-audiences/audience-selector";
import { useHyperlabFailure } from "@/packages/hyperlab/explaining-failures/use-hyperlab-failure";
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

import type { ExperimentChanges } from "../experiment-changes";
import { trafficTabMessages as messages } from "./traffic-tab.messages";

const FULL_ROLLOUT = 10_000;

/**
 * Saves one card. Each card saves on its own, so a refused schedule does not hold back a name.
 * `onSaved` gets the draft that was sent: the fields stay open while it is on its way.
 */
function useCardSave<T>(
  send: (draft: T) => Promise<unknown>,
  onSaved: (draft: T) => Promise<unknown>,
) {
  const intl = useIntl();
  const failure = useHyperlabFailure();
  const done = useDoneMark();
  const save = useAction({
    onStart: failure.clear,
    run: send,
    onDone: async (_result, draft) => {
      await onSaved(draft);
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onFail: (_draft, error) => failure.show(messages.changeFailed, error),
  });
  return { save, failure: failure.notice, done };
}

function SettingsCard({
  title,
  isDirty,
  canEdit,
  canSave = true,
  isSaving,
  done,
  failure,
  onSave,
  saveLabel,
  children,
}: {
  title: ReactNode;
  isDirty: boolean;
  canEdit: boolean;
  canSave?: boolean;
  isSaving: boolean;
  /** What its button says once the card is saved. */
  done: DoneMarkState;
  /** Says that the card was not saved, above its button. */
  failure: ReactNode;
  onSave: () => void;
  saveLabel: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle tagName="h2">{title}</CardTitle>
      </CardHeader>
      <CardContent spacing="2u">
        {children}
        {failure}
      </CardContent>
      {canEdit ? (
        <CardFooter>
          <Button
            type="button"
            onClick={onSave}
            pending={isSaving}
            pendingLabel={<FormattedMessage {...messages.saving} />}
            done={done.labelAt()}
            disabled={!isDirty || !canSave}
          >
            {saveLabel}
          </Button>
        </CardFooter>
      ) : null}
    </Card>
  );
}

export const HyperlabTrafficTab = observer(function HyperlabTrafficTab({
  store,
  changes,
  audiences,
  renderAudienceLink,
  experiment,
  variants,
  canEdit,
  onReload,
}: {
  /** The unsaved changes of the page. */
  store: HyperlabExperimentStore;
  changes: ExperimentChanges;
  audiences: readonly HyperlabAudience[];
  renderAudienceLink: (audienceId: string) => ReactElement;
  experiment: HyperlabExperiment;
  variants: HyperlabVariant[];
  canEdit: boolean;
  onReload: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const {
    save: saveDetails,
    failure: detailsFailure,
    done: detailsDone,
  } = useCardSave(
    (_draft: typeof store.detailsDraft) =>
      changes.update({
        name: store.name.trim(),
        ...(store.scheduleDirty
          ? {
              timezone: store.timezone,
              startAt: store.startWall.iso,
              endAt: store.endWall.iso,
            }
          : {}),
      }),
    async (draft) => {
      store.markDetailsSaved(draft);
      await onReload();
    },
  );
  const {
    save: saveRollout,
    failure: rolloutFailure,
    done: rolloutDone,
  } = useCardSave(
    (draft: typeof store.rolloutDraft) =>
      changes.update({
        audienceId: draft.audienceId || null,
        rolloutPercentage: draft.rolloutPercentage,
      }),
    async (draft) => {
      store.markRolloutSaved(draft);
      await onReload();
    },
  );
  const {
    save: saveSplits,
    failure: splitsFailure,
    done: splitsDone,
  } = useCardSave(
    (splits: Record<string, number>) =>
      changes.shareTraffic(
        variants.map((variant) => ({
          variantId: variant.id,
          rolloutPercentage: splits[variant.id] ?? variant.rolloutPercentage,
        })),
      ),
    async (splits) => {
      store.markSplitsSaved(splits);
      await onReload();
    },
  );

  function splitEvenly() {
    const shares = equalVariantRollouts(variants.length);
    variants.forEach((variant, index) => store.setVariantSplit(variant.id, shares[index] ?? 0));
  }

  return (
    <Rows spacing="2u">
      <SettingsCard
        title={<FormattedMessage {...messages.detailsCardTitle} />}
        isDirty={store.detailsDirty}
        canEdit={canEdit}
        canSave={Boolean(store.name.trim()) && (!store.scheduleDirty || store.scheduleReady)}
        isSaving={saveDetails.isPending}
        done={detailsDone}
        failure={detailsFailure}
        onSave={() => saveDetails.start(store.detailsDraft)}
        saveLabel={<FormattedMessage {...messages.save} />}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="hyperlab-experiment-name">
              <FormattedMessage {...experimentWordsMessages.experimentNameLabel} />
            </FieldLabel>
            <Input
              id="hyperlab-experiment-name"
              value={store.name}
              maxLength={255}
              onChange={(event) => store.setName(event.target.value)}
              disabled={!canEdit}
            />
          </Field>
          <HyperlabScheduleFields
            value={store.detailsDraft}
            onChange={(patch) => store.patchSchedule(patch)}
            disabled={!canEdit}
          />
        </FieldGroup>
      </SettingsCard>

      <SettingsCard
        title={<FormattedMessage {...messages.rolloutCardTitle} />}
        isDirty={store.rolloutDirty}
        canEdit={canEdit}
        isSaving={saveRollout.isPending}
        done={rolloutDone}
        failure={rolloutFailure}
        onSave={() => saveRollout.start(store.rolloutDraft)}
        saveLabel={<FormattedMessage {...messages.saveRollout} />}
      >
        <Rows spacing="2u">
          <HyperlabAudienceSelector
            audiences={audiences}
            renderAudienceLink={renderAudienceLink}
            value={store.audienceId}
            onChange={(value) => store.setAudienceId(value)}
            disabled={!canEdit}
            hint={intl.formatMessage(experimentWordsMessages.audienceRolloutHint)}
          />
          <HyperlabRolloutControl
            id="hyperlab-experiment-rollout"
            value={store.rolloutPercentage}
            onChange={(value) => store.setRolloutPercentage(value)}
            disabled={!canEdit}
          />
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.rolloutHint} />
          </TypographyP>
        </Rows>
      </SettingsCard>

      {experiment.kind === "ab" && variants.length > 0 ? (
        <SettingsCard
          title={<FormattedMessage {...experimentWordsMessages.variantSplitTitle} />}
          isDirty={store.splitDirty}
          canEdit={canEdit}
          canSave={store.splitTotal === FULL_ROLLOUT}
          isSaving={saveSplits.isPending}
          done={splitsDone}
          failure={splitsFailure}
          onSave={() => saveSplits.start({ ...store.variantSplits })}
          saveLabel={<FormattedMessage {...messages.saveVariantSplits} />}
        >
          <Rows spacing="2u">
            {variants.map((variant) => (
              <HyperlabRolloutControl
                key={variant.id}
                id={`hyperlab-variant-split-${variant.id}`}
                value={store.variantSplits[variant.id] ?? variant.rolloutPercentage}
                onChange={(next) => store.setVariantSplit(variant.id, next)}
                disabled={!canEdit}
                label={variant.key}
              />
            ))}
            <Row spacing="1u" align="spaceBetween" alignY="center">
              <TypographyP
                size="small"
                tone={store.splitTotal === FULL_ROLLOUT ? "subtle" : "critical"}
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
                  changes={changes}
                  audiences={audiences}
                  renderAudienceLink={renderAudienceLink}
                  variant={variant}
                  canEdit={canEdit}
                  onReload={onReload}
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
  changes,
  audiences,
  renderAudienceLink,
  variant,
  canEdit,
  onReload,
}: {
  /** The unsaved changes of the page. */
  store: HyperlabExperimentStore;
  changes: ExperimentChanges;
  audiences: readonly HyperlabAudience[];
  renderAudienceLink: (audienceId: string) => ReactElement;
  variant: HyperlabVariant;
  canEdit: boolean;
  onReload: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const audienceId = store.variantAudience(variant);
  const { save, failure, done } = useCardSave(
    (draft: string) => changes.updateVariant(variant.id, { audienceId: draft || null }),
    onReload,
  );
  return (
    <Rows spacing="1u">
      <Row spacing="1u" alignY="center">
        <TypographyP size="small" weight="medium">
          {variant.key}
        </TypographyP>
        {done.markAt()}
      </Row>
      <HyperlabAudienceSelector
        audiences={audiences}
        renderAudienceLink={renderAudienceLink}
        value={audienceId}
        onChange={(value) => store.setVariantAudience(variant.id, value)}
        disabled={!canEdit}
        hint={intl.formatMessage(experimentWordsMessages.variantAudienceHint)}
      />
      {canEdit && audienceId !== (variant.audienceId ?? "") ? (
        <Button
          type="button"
          size="sm"
          width="content"
          onClick={() => save.start(audienceId)}
          disabled={save.isPending}
        >
          <FormattedMessage {...messages.save} />
        </Button>
      ) : null}
      {failure}
    </Rows>
  );
});
