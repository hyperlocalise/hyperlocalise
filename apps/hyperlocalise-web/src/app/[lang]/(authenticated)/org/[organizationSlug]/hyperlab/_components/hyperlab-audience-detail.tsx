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
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { WarningIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Grid } from "@/components/ui/layout/grid";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Text, Title, TypographyP } from "@/components/ui/typography";

import { useUnsavedChangesLeaveGuard } from "../../_components/unsaved-changes-leave-guard";
import type { AudienceDraft } from "@/packages/hyperlab/building-audiences/audience-store";
import { HyperlabAudienceQueryBridge } from "../store/hyperlab-query-bridge";
import {
  HyperlabWorkspaceProvider,
  useHyperlabWorkspace,
} from "../store/hyperlab-workspace-context";
import { hyperlabMessages } from "./hyperlab.messages";
import {
  HyperlabRequestError,
  useHyperlabClient,
  hyperlabQueryKeys,
  readHyperlabJson,
  type HyperlabAudience,
  type HyperlabUsage,
  type HyperlabUsageExperiment,
} from "./hyperlab-api";
import { HyperlabAudienceTest } from "@/packages/hyperlab/building-audiences/audience-test";
import {
  ruleGroupToCriterion,
  ruleProblem,
  summarizeCriterion,
} from "@/packages/hyperlab/building-audiences/audience-criterion";
import { HyperlabCriterionBuilder } from "@/packages/hyperlab/building-audiences/criterion-builder";
import { experimentState } from "@/packages/hyperlab/running-experiments/experiment-state";
import { hyperlabLibraryMessages as messages } from "./hyperlab-library.messages";
import { HyperlabPageShell } from "./hyperlab-page-shell";
import { HyperlabLoadError, HyperlabLoadingRows } from "./hyperlab-ui";
import { libraryPaths, usageFromError, usageOf } from "./hyperlab-usage";
import {
  AudienceUsageTable,
  DeleteSharedItem,
  ExperimentLink,
  ExperimentProjects,
  SaveErrorAlert,
} from "./hyperlab-usage-ui";

type AudienceDetailData = { audience: HyperlabAudience; usage?: HyperlabUsage };

type AudienceDetailProps = {
  organizationSlug: string;
  /** Null creates a new audience. */
  audienceId: string | null;
  /** Set inside a project's Releases, for the way back. The audience itself is the workspace's. */
  projectId?: string;
  canWrite: boolean;
};

export function HyperlabAudienceDetail(props: AudienceDetailProps) {
  return (
    <HyperlabWorkspaceProvider>
      <HyperlabAudienceEditor {...props} />
    </HyperlabWorkspaceProvider>
  );
}

const HyperlabAudienceEditor = observer(function HyperlabAudienceEditor({
  organizationSlug,
  audienceId,
  projectId,
  canWrite,
}: AudienceDetailProps) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const { audience: store } = useHyperlabWorkspace();
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(store.isDirty);
  const [showProblems, setShowProblems] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const dependencies = useRef<HTMLElement>(null);
  const paths = libraryPaths(organizationSlug, "audiences", projectId);
  const isNew = audienceId === null;
  const queryKey = hyperlabQueryKeys.audience(organizationSlug, audienceId ?? "new");

  useEffect(() => {
    if (isNew) {
      store.startNew();
    }
  }, [isNew, store]);

  const detailQuery = useQuery({
    queryKey,
    enabled: !isNew,
    queryFn: async () => {
      const response = await client.audiences[":audienceId"].$get({
        param: { organizationSlug, audienceId: audienceId ?? "" },
      });
      return readHyperlabJson<AudienceDetailData>(
        response,
        intl.formatMessage(hyperlabMessages.loadError),
      );
    },
  });
  const audience = detailQuery.data?.audience;
  const usage = usageOf(detailQuery.data);
  const setUsage = (next: HyperlabUsage) =>
    queryClient.setQueryData<AudienceDetailData>(queryKey, (current) =>
      current ? { ...current, usage: next } : current,
    );

  const refreshShared = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.audiences(organizationSlug) }),
      queryClient.invalidateQueries({ queryKey: hyperlabQueryKeys.experiments(organizationSlug) }),
    ]);

  const done = useDoneMark();
  const saveMutation = useMutation({
    mutationFn: async ({ draft, revision }: { draft: AudienceDraft; revision: string }) => {
      const json = {
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        criterion: ruleGroupToCriterion(draft.group),
      };
      const response = isNew
        ? await client.audiences.$post({ param: { organizationSlug }, json })
        : await client.audiences[":audienceId"].$put({
            param: { organizationSlug, audienceId },
            json: {
              ...json,
              expectedUpdatedAt: store.baseUpdatedAt ?? undefined,
              expectedUsageRevision: revision || undefined,
            },
          });
      return readHyperlabJson<{ audience: HyperlabAudience }>(
        response,
        intl.formatMessage(messages.saveFailed),
      );
    },
    onSuccess: async ({ audience: saved }, { draft }) => {
      store.markSaved(draft, saved);
      setIsReviewing(false);
      setShowProblems(false);
      if (isNew) {
        void refreshShared();
        leaveTo(paths.item(saved.id));
        return;
      }
      queryClient.setQueryData<AudienceDetailData>(queryKey, (current) => ({
        ...current,
        audience: saved,
      }));
      await refreshShared();
      done.show(intl.formatMessage(doneMarkMessages.saved));
    },
    onError: (error) => {
      const currentUsage = usageFromError(error);
      if (currentUsage) {
        // What was reviewed is no longer what the save would change.
        setUsage(currentUsage);
        setIsReviewing(true);
      }
      if (error instanceof HyperlabRequestError && error.code === "audience_changed") {
        const { audience: newer } = error.details as { audience: HyperlabAudience };
        queryClient.setQueryData<AudienceDetailData>(queryKey, (current) => ({
          ...current,
          audience: newer,
        }));
        setIsReviewing(false);
      }
    },
  });
  const saveCode =
    saveMutation.error instanceof HyperlabRequestError ? saveMutation.error.code : null;

  const [isPreparing, setIsPreparing] = useState(false);
  const nameMissing = store.name.trim() === "";
  const hasProblems = nameMissing || store.group.rules.some((rule) => ruleProblem(rule) !== null);

  async function submit() {
    setShowProblems(true);
    if (hasProblems) {
      return;
    }
    saveMutation.reset();
    if (isNew) {
      saveMutation.mutate({ draft: store.currentDraft, revision: "" });
      return;
    }
    // Reviewed against the experiments that use the audience now, not when the page loaded.
    setIsPreparing(true);
    const fresh = await detailQuery.refetch();
    setIsPreparing(false);
    if (fresh.isError || !fresh.data) {
      return;
    }
    if (fresh.data.audience.updatedAt !== store.baseUpdatedAt) {
      return;
    }
    if (usageOf(fresh.data).experiments.length > 0) {
      setIsReviewing(true);
    } else {
      saveMutation.mutate({
        draft: store.currentDraft,
        revision: usageOf(fresh.data).revision,
      });
    }
  }

  const isReady = isNew || audience !== undefined;
  const isBusy = isPreparing || saveMutation.isPending;
  const inUse = usage.experiments.length > 0;
  const states = usage.experiments.map((experiment) => experimentState(experiment));
  const running = states.filter((state) => state === "running").length;
  const scheduled = states.filter((state) => state === "scheduled").length;

  return (
    <>
      {isNew ? null : (
        <HyperlabAudienceQueryBridge organizationSlug={organizationSlug} audienceId={audienceId} />
      )}
      {leaveGuardDialog}
      <HyperlabPageShell
        testId="page-hyperlab-audience-detail"
        title={
          isNew
            ? intl.formatMessage(messages.newAudienceTitle)
            : (audience?.name ?? intl.formatMessage(hyperlabMessages.audiencesTitle))
        }
        backHref={paths.list}
        actions={
          <>
            <Badge variant="outline">
              <FormattedMessage {...messages.workspaceBadge} />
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
                <Button variant="outline" render={<Link href={paths.list} />}>
                  <FormattedMessage {...messages.cancel} />
                </Button>
                <Button
                  type="button"
                  pending={isBusy}
                  done={done.labelAt()}
                  disabled={!isNew && (!store.isDirty || store.hasNewer)}
                  onClick={() => void submit()}
                >
                  <FormattedMessage
                    {...(saveMutation.isPending
                      ? messages.saving
                      : isNew
                        ? messages.createAudience
                        : inUse
                          ? messages.reviewChanges
                          : messages.saveChanges)}
                  />
                </Button>
              </>
            ) : null}
          </>
        }
      >
        {detailQuery.isError ? (
          <HyperlabLoadError error={detailQuery.error} onRetry={() => void detailQuery.refetch()} />
        ) : null}
        {!isReady && detailQuery.isPending ? <HyperlabLoadingRows /> : null}
        {isReady ? (
          <Rows spacing="3u">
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
            ) : saveMutation.error && !isReviewing && saveCode !== "audience_changed" ? (
              <SaveErrorAlert error={saveMutation.error} />
            ) : null}
            {inUse ? (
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
            <Grid columns={{ small: 2, base: 1 }} spacing="2u">
              <Field>
                <FieldLabel htmlFor="hyperlab-audience-name">
                  <FormattedMessage {...hyperlabMessages.audienceNameLabel} />
                </FieldLabel>
                <Input
                  id="hyperlab-audience-name"
                  value={store.name}
                  maxLength={255}
                  aria-invalid={showProblems && nameMissing}
                  placeholder={intl.formatMessage(hyperlabMessages.audienceNamePlaceholder)}
                  onChange={(event) => store.setName(event.target.value)}
                  disabled={!canWrite}
                />
                {showProblems && nameMissing ? (
                  <FieldError>
                    <FormattedMessage {...messages.nameProblem} />
                  </FieldError>
                ) : null}
              </Field>
              <Field>
                <FieldLabel htmlFor="hyperlab-audience-note">
                  <FormattedMessage {...hyperlabMessages.audienceDescriptionLabel} />
                </FieldLabel>
                <Input
                  id="hyperlab-audience-note"
                  value={store.description}
                  onChange={(event) => store.setDescription(event.target.value)}
                  disabled={!canWrite}
                />
              </Field>
            </Grid>
            <Rows tagName="section" spacing="1.5u">
              <Title tagName="h2" typographyRole="section-title">
                <FormattedMessage {...hyperlabMessages.audienceRulesTitle} />
              </Title>
              {showProblems && hasProblems ? (
                <TypographyP size="small" tone="critical" role="alert">
                  <FormattedMessage {...messages.fixProblems} />
                </TypographyP>
              ) : null}
              <HyperlabCriterionBuilder
                group={store.group}
                onChange={(group) => store.setGroup(group)}
                disabled={!canWrite}
                showProblems={showProblems}
              />
              {store.group.rules.length + store.group.nested.length === 0 ? (
                <TypographyP size="small">
                  <FormattedMessage {...messages.everyoneNote} />
                </TypographyP>
              ) : null}
            </Rows>
            <HyperlabAudienceTest group={store.group} />
            {isNew ? null : (
              <section ref={dependencies} className="flex scroll-mt-4 flex-col gap-3">
                <Title tagName="h2" typographyRole="section-title">
                  <FormattedMessage {...messages.usedByTitle} />
                </Title>
                {inUse ? (
                  <AudienceUsageTable
                    organizationSlug={organizationSlug}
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
                organizationSlug={organizationSlug}
                kind="audience"
                name={audience.name}
                usage={usage}
                onUsage={setUsage}
                request={async () => {
                  const response = await client.audiences[":audienceId"].$delete({
                    param: { organizationSlug, audienceId: audience.id },
                  });
                  if (!response.ok) {
                    await readHyperlabJson(response, intl.formatMessage(messages.deleteFailed));
                  }
                }}
                onDeleted={() => {
                  void refreshShared();
                  leaveTo(paths.list);
                }}
              />
            ) : null}
          </Rows>
        ) : null}
      </HyperlabPageShell>
      {isReviewing && audience ? (
        <AudienceReviewDialog
          organizationSlug={organizationSlug}
          name={audience.name}
          current={audience.criterion}
          proposed={ruleGroupToCriterion(store.group)}
          experiments={usage.experiments}
          isPending={saveMutation.isPending}
          error={saveMutation.error}
          onCancel={() => {
            setIsReviewing(false);
            saveMutation.reset();
          }}
          onConfirm={() =>
            saveMutation.mutate({ draft: store.currentDraft, revision: usage.revision })
          }
        />
      ) : null}
    </>
  );
});

/** What a save changes, and where, before it changes it. */
function AudienceReviewDialog({
  organizationSlug,
  name,
  current,
  proposed,
  experiments,
  isPending,
  error,
  onCancel,
  onConfirm,
}: {
  organizationSlug: string;
  name: string;
  current: unknown;
  proposed: unknown;
  experiments: readonly HyperlabUsageExperiment[];
  isPending: boolean;
  error: Error | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const groups: { title: MessageDescriptor; experiments: HyperlabUsageExperiment[] }[] = [
    { title: messages.confirmRunning, states: ["running"] },
    { title: messages.confirmLater, states: ["scheduled", "draft"] },
    { title: messages.confirmPast, states: ["ended", "archived"] },
  ].map(({ title, states }) => ({
    title,
    experiments: experiments.filter((experiment) => states.includes(experimentState(experiment))),
  }));

  return (
    <AlertDialog open onOpenChange={(open) => !open && !isPending && onCancel()}>
      <AlertDialogContent size="xl">
        <AlertDialogHeader>
          <AlertDialogTitle>
            <FormattedMessage {...messages.confirmTitle} values={{ name }} />
          </AlertDialogTitle>
          <AlertDialogDescription>
            <FormattedMessage {...messages.confirmDescription} />
          </AlertDialogDescription>
        </AlertDialogHeader>
        <dl className="grid gap-3 rounded-lg border border-border p-3 text-sm sm:grid-cols-2">
          {(
            [
              [messages.currentRules, current],
              [messages.proposedRules, proposed],
            ] as const
          ).map(([label, criterion]) => (
            <Rows key={label.defaultMessage} spacing="0.5u" minWidth="0">
              <dt className="text-xs text-muted-foreground">
                <FormattedMessage {...label} />
              </dt>
              <dd className="break-words">
                {summarizeCriterion(criterion) || <FormattedMessage {...messages.everyone} />}
              </dd>
            </Rows>
          ))}
        </dl>
        <ScrollArea maxHeight="medium">
          <Rows spacing="1.5u" textSize="small">
            {groups.map((group) =>
              group.experiments.length > 0 ? (
                <Rows key={group.title.defaultMessage as string} spacing="0.5u">
                  <Text size="xsmall" weight="medium" tone="subtle">
                    <FormattedMessage {...group.title} />
                  </Text>
                  <List spacing="0.5u">
                    {group.experiments.map((experiment) => (
                      <li key={experiment.id} className="flex flex-wrap items-baseline gap-x-2">
                        <ExperimentLink
                          organizationSlug={organizationSlug}
                          experiment={experiment}
                        />
                        <Text tagName="span" size="xsmall" tone="subtlest">
                          {experiment.wholeExperiment
                            ? null
                            : `${experiment.variants.map((variant) => variant.key).join(", ")} · `}
                          <ExperimentProjects experiment={experiment} />
                        </Text>
                      </li>
                    ))}
                  </List>
                </Rows>
              ) : null,
            )}
          </Rows>
        </ScrollArea>
        {error ? (
          usageFromError(error) ? (
            <Alert intent="warning" announce="urgent">
              <AlertDescription>
                <FormattedMessage {...messages.usageChanged} />
              </AlertDescription>
            </Alert>
          ) : (
            <SaveErrorAlert error={error} />
          )
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>
            <FormattedMessage {...messages.cancel} />
          </AlertDialogCancel>
          <Button
            type="button"
            pending={isPending}
            pendingLabel={<FormattedMessage {...messages.saving} />}
            onClick={onConfirm}
          >
            <FormattedMessage {...messages.confirmButton} />
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
