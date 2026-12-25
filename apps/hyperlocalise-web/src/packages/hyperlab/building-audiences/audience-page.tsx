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
import { WarningIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useRef, useState, type ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LockedNote } from "@/components/ui/locked";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { useAction } from "@/hooks/use-action";
import { HyperlabRequestError } from "@/packages/hyperlab/explaining-failures/request-error";
import { SaveErrorAlert } from "@/packages/hyperlab/explaining-failures/save-error-alert";
import { experimentState } from "@/packages/hyperlab/running-experiments/experiment-state";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { HyperlabLoadingRows } from "@/packages/hyperlab/showing-pages/loading-rows";
import { HyperlabPageShell } from "@/packages/hyperlab/showing-pages/page-shell";
import { AudienceUsageTable } from "@/packages/hyperlab/tracking-usage/audience-usage-table";
import { DeleteSharedItem } from "@/packages/hyperlab/tracking-usage/delete-shared-item";
import {
  usageFromError,
  usageOf,
  type HyperlabUsage,
  type RenderUsageLink,
} from "@/packages/hyperlab/tracking-usage/usage";
import { flagPageMessages } from "@/packages/hyperlab/editing-flags/flag-page.messages";

import type { HyperlabAudience } from "./audience";
import {
  ruleGroupToCriterion,
  ruleProblem,
  summarizeCriterion,
  type ExperimentCriterionNode,
} from "./audience-criterion";
import type { AudienceDraft, HyperlabAudienceStore } from "./audience-store";
import { HyperlabAudienceTest } from "./audience-test";
import { HyperlabCriterionBuilder } from "./criterion-builder";
import { AudienceReviewDialog } from "./reviewing-changes/audience-review-dialog";
import { audiencePageMessages as messages } from "./audience-page.messages";

type AudienceDetail = { audience: HyperlabAudience; usage?: HyperlabUsage };

/** What a save sends. The expected values let the server refuse a change that nobody reviewed. */
export type AudienceChange = {
  name: string;
  description: string | null;
  criterion: ExperimentCriterionNode | null;
  expectedUpdatedAt?: string;
  expectedUsageRevision?: string;
};

/** One audience, or a new one: its rules, a test of them, and the experiments that use it. */
export const HyperlabAudiencePage = observer(function HyperlabAudiencePage({
  store,
  detail,
  isNew,
  canWrite,
  onSave,
  onSaved,
  onReload,
  onUsageChange,
  onNewer,
  onDelete,
  onDeleted,
  listLink,
  renderExperimentLink,
}: {
  /** The unsaved audience. */
  store: HyperlabAudienceStore;
  /** The saved audience. A new one has none. */
  detail: Loaded<AudienceDetail>;
  isNew: boolean;
  canWrite: boolean;
  onSave: (change: AudienceChange) => Promise<HyperlabAudience>;
  /** Runs after a save, before the page says that it worked. */
  onSaved: (audience: HyperlabAudience) => Promise<unknown>;
  /** Reads the audience again. Null when that failed. */
  onReload: () => Promise<AudienceDetail | null>;
  /** A refused save or delete says what uses the audience now. */
  onUsageChange: (usage: HyperlabUsage) => void;
  /** A refused save carries what someone else saved. */
  onNewer: (audience: HyperlabAudience) => void;
  onDelete: () => Promise<unknown>;
  onDeleted: () => void;
  /** A link without content, back to the list. */
  listLink: ReactElement;
  renderExperimentLink: RenderUsageLink;
}) {
  const intl = useIntl();
  const [showProblems, setShowProblems] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const dependencies = useRef<HTMLElement>(null);
  const audience = detail.data?.audience;
  const usage = usageOf(detail.data);

  const done = useDoneMark();
  const saving = useAction({
    run: ({ draft, revision }: { draft: AudienceDraft; revision: string }) =>
      onSave({
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        criterion: ruleGroupToCriterion(draft.group),
        ...(isNew
          ? {}
          : {
              expectedUpdatedAt: store.baseUpdatedAt ?? undefined,
              expectedUsageRevision: revision || undefined,
            }),
      }),
    onDone: async (saved, { draft }) => {
      store.markSaved(draft, saved);
      setIsReviewing(false);
      setShowProblems(false);
      await onSaved(saved);
      if (!isNew) {
        done.show(intl.formatMessage(doneMarkMessages.saved));
      }
    },
    onFail: (_input, error) => {
      const currentUsage = usageFromError(error);
      if (currentUsage) {
        // What was reviewed is no longer what the save would change.
        onUsageChange(currentUsage);
        setIsReviewing(true);
      }
      if (error instanceof HyperlabRequestError && error.code === "audience_changed") {
        onNewer((error.details as { audience: HyperlabAudience }).audience);
        setIsReviewing(false);
      }
    },
  });
  const saveCode = saving.error instanceof HyperlabRequestError ? saving.error.code : null;

  const [isPreparing, setIsPreparing] = useState(false);
  const nameMissing = store.name.trim() === "";
  const hasProblems = nameMissing || store.group.rules.some((rule) => ruleProblem(rule) !== null);

  async function submit() {
    setShowProblems(true);
    if (hasProblems) {
      return;
    }
    saving.clearError();
    if (isNew) {
      saving.start({ draft: store.currentDraft, revision: "" });
      return;
    }
    // Reviewed against the experiments that use the audience now, not when the page loaded.
    setIsPreparing(true);
    const fresh = await onReload();
    setIsPreparing(false);
    if (!fresh) {
      return;
    }
    if (fresh.audience.updatedAt !== store.baseUpdatedAt) {
      return;
    }
    if (usageOf(fresh).experiments.length > 0) {
      setIsReviewing(true);
    } else {
      saving.start({
        draft: store.currentDraft,
        revision: usageOf(fresh).revision,
      });
    }
  }

  const isReady = isNew || audience !== undefined;
  const isBusy = isPreparing || saving.isPending;
  const inUse = usage.experiments.length > 0;
  const states = usage.experiments.map((experiment) => experimentState(experiment));
  const running = states.filter((state) => state === "running").length;
  const scheduled = states.filter((state) => state === "scheduled").length;

  return (
    <>
      <HyperlabPageShell
        testId="page-hyperlab-audience-detail"
        title={
          isNew
            ? intl.formatMessage(messages.newAudienceTitle)
            : (audience?.name ?? intl.formatMessage(messages.audiencesTitle))
        }
        backLink={listLink}
        actions={
          <>
            <Badge variant="outline">
              <FormattedMessage {...flagPageMessages.workspaceBadge} />
            </Badge>
            {inUse ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => dependencies.current?.scrollIntoView({ block: "start" })}
              >
                <FormattedMessage {...messages.viewDependencies} />
              </Button>
            ) : null}
            {canWrite && isReady ? (
              <>
                <Button variant="outline" render={listLink}>
                  <FormattedMessage {...flagPageMessages.cancel} />
                </Button>
                <Button
                  type="button"
                  pending={isBusy}
                  done={done.labelAt()}
                  disabled={!isNew && (!store.isDirty || store.hasNewer)}
                  onClick={() => void submit()}
                >
                  <FormattedMessage
                    {...(saving.isPending
                      ? flagPageMessages.saving
                      : isNew
                        ? messages.createAudience
                        : inUse
                          ? messages.reviewChanges
                          : flagPageMessages.saveChanges)}
                  />
                </Button>
              </>
            ) : null}
          </>
        }
      >
        {detail.error ? <HyperlabLoadError error={detail.error} onRetry={detail.onRetry} /> : null}
        {!isReady && detail.isPending ? <HyperlabLoadingRows /> : null}
        {isReady ? (
          <Rows spacing="3u">
            {canWrite ? null : (
              <LockedNote kind="viewOnly">
                <FormattedMessage {...messages.viewOnly} />
              </LockedNote>
            )}
            {isNew ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.newAudienceIntro} />
              </TypographyP>
            ) : null}
            {store.hasNewer && audience ? (
              <Alert intent="warning" announce="urgent">
                <WarningIcon aria-hidden />
                <AlertTitle>
                  <FormattedMessage {...messages.conflictTitle} />
                </AlertTitle>
                <AlertDescription spacing="1.5u">
                  <Text tagName="span" size="inherit">
                    <FormattedMessage
                      {...messages.conflictBody}
                      values={{
                        rules:
                          summarizeCriterion(audience.criterion) ||
                          intl.formatMessage(messages.everyone),
                      }}
                    />
                  </Text>
                  <Row
                    tagName="span"
                    spacing="1u"
                    wrap="wrap"
                    constrainChildren={false}
                    width="auto"
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => store.useNewer()}
                    >
                      <FormattedMessage {...messages.conflictUseTheirs} />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => store.keepDraft()}
                    >
                      <FormattedMessage {...messages.conflictKeepMine} />
                    </Button>
                  </Row>
                </AlertDescription>
              </Alert>
            ) : saving.error && !isReviewing && saveCode !== "audience_changed" ? (
              <SaveErrorAlert error={saving.error} />
            ) : null}
            {inUse && canWrite ? (
              <Alert intent="warning" announce="static">
                <WarningIcon aria-hidden />
                <AlertTitle>
                  <FormattedMessage {...messages.impactTitle} />
                </AlertTitle>
                <AlertDescription spacing="0">
                  {running > 0 ? (
                    <Text tagName="span" size="inherit">
                      <FormattedMessage {...messages.impactRunning} values={{ count: running }} />
                    </Text>
                  ) : null}
                  {scheduled > 0 ? (
                    <Text tagName="span" size="inherit">
                      <FormattedMessage
                        {...messages.impactScheduled}
                        values={{ count: scheduled }}
                      />
                    </Text>
                  ) : null}
                  {running + scheduled === 0 ? <FormattedMessage {...messages.impactNone} /> : null}
                </AlertDescription>
              </Alert>
            ) : null}
            <ViewOnlyFields when={!canWrite}>
              <Grid columns={{ small: 2, base: 1 }} spacing="2u">
                <Field>
                  <FieldLabel htmlFor="hyperlab-audience-name">
                    <FormattedMessage {...messages.audienceNameLabel} />
                  </FieldLabel>
                  <Input
                    id="hyperlab-audience-name"
                    value={store.name}
                    maxLength={255}
                    aria-invalid={showProblems && nameMissing}
                    placeholder={intl.formatMessage(messages.audienceNamePlaceholder)}
                    onChange={(event) => store.setName(event.target.value)}
                  />
                  {showProblems && nameMissing ? (
                    <FieldError>
                      <FormattedMessage {...messages.nameProblem} />
                    </FieldError>
                  ) : null}
                </Field>
                <Field>
                  <FieldLabel htmlFor="hyperlab-audience-note">
                    <FormattedMessage {...messages.audienceDescriptionLabel} />
                  </FieldLabel>
                  <Input
                    id="hyperlab-audience-note"
                    value={store.description}
                    onChange={(event) => store.setDescription(event.target.value)}
                  />
                </Field>
              </Grid>
              <Rows tagName="section" spacing="1.5u">
                <Title tagName="h2" typographyRole="section-title">
                  <FormattedMessage {...messages.audienceRulesTitle} />
                </Title>
                {showProblems && hasProblems ? (
                  <TypographyP size="small" tone="critical" role="alert">
                    <FormattedMessage {...messages.fixProblems} />
                  </TypographyP>
                ) : null}
                <HyperlabCriterionBuilder
                  group={store.group}
                  onChange={(group) => store.setGroup(group)}
                  showProblems={showProblems}
                />
                {store.group.rules.length + store.group.nested.length === 0 ? (
                  <TypographyP size="small">
                    <FormattedMessage {...messages.everyoneNote} />
                  </TypographyP>
                ) : null}
              </Rows>
            </ViewOnlyFields>
            <HyperlabAudienceTest group={store.group} />
            {isNew ? null : (
              <section ref={dependencies} className="flex scroll-mt-4 flex-col gap-3">
                <Title tagName="h2" typographyRole="section-title">
                  <FormattedMessage {...messages.usedByTitle} />
                </Title>
                {inUse ? (
                  <AudienceUsageTable
                    renderExperimentLink={renderExperimentLink}
                    experiments={usage.experiments}
                  />
                ) : (
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.usedByEmpty} />
                  </TypographyP>
                )}
              </section>
            )}
            {canWrite && audience ? (
              <DeleteSharedItem
                renderExperimentLink={renderExperimentLink}
                kind="audience"
                name={audience.name}
                usage={usage}
                onUsage={onUsageChange}
                onDelete={onDelete}
                onDeleted={onDeleted}
              />
            ) : null}
          </Rows>
        ) : null}
      </HyperlabPageShell>
      {isReviewing && audience ? (
        <AudienceReviewDialog
          renderExperimentLink={renderExperimentLink}
          name={audience.name}
          current={audience.criterion}
          proposed={ruleGroupToCriterion(store.group)}
          experiments={usage.experiments}
          isPending={saving.isPending}
          error={saving.error}
          onCancel={() => {
            setIsReviewing(false);
            saving.clearError();
          }}
          onConfirm={() => saving.start({ draft: store.currentDraft, revision: usage.revision })}
        />
      ) : null}
    </>
  );
});
