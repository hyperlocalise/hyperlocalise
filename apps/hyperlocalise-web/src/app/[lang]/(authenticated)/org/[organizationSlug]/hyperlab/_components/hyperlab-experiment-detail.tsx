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
import { useMemo, useState } from "react";
import { PlusIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TypographyP } from "@/components/ui/typography";

import { useUnsavedChangesLeaveGuard } from "../../_components/unsaved-changes-leave-guard";
import { HyperlabExperimentQueryBridge } from "../store/hyperlab-query-bridge";
import {
  HyperlabWorkspaceProvider,
  useHyperlabWorkspace,
} from "../store/hyperlab-workspace-context";
import { HyperlabAllocationBar } from "@/packages/hyperlab/splitting-traffic/allocation-bar";
import {
  useHyperlabClient,
  hyperlabQueryKeys,
  readHyperlabJson,
  type HyperlabAllocation,
  type HyperlabAssignment,
  type HyperlabExperiment,
  type HyperlabFlag,
  type HyperlabOtaDistribution,
  type HyperlabVariant,
} from "./hyperlab-api";
import { HyperlabExperimentActivity } from "./hyperlab-experiment-activity";
import { hyperlabMessages as messages } from "./hyperlab.messages";
import { hyperlabExperimentMessages as experimentMessages } from "./hyperlab-experiment.messages";
import { experimentState } from "@/packages/hyperlab/running-experiments/experiment-state";
import { HyperlabIssues, useHyperlabFailure } from "./hyperlab-issues";
import { HyperlabLifecycleActions } from "./hyperlab-lifecycle-actions";
import { HyperlabPackComparison } from "./hyperlab-pack-comparison";
import { HyperlabPageShell } from "./hyperlab-page-shell";
import {
  useHyperlabDistributionsQuery,
  useHyperlabFlagsQuery,
  useHyperlabReadinessQuery,
} from "./hyperlab-queries";
import { formatScheduleRange } from "@/packages/hyperlab/scheduling-experiments/experiment-schedule";
import { equalVariantRollouts } from "@/packages/hyperlab/splitting-traffic/rollout";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";
import { HyperlabTestVisitorDialog } from "./hyperlab-test-visitor-dialog";
import { HyperlabTrafficTab } from "./hyperlab-traffic-tab";
import { HyperlabLoadError, HyperlabLoadingRows } from "./hyperlab-ui";
import { HyperlabVariantCard } from "./hyperlab-variant-card";

type ExperimentDetail = {
  experiment: HyperlabExperiment;
  variants: HyperlabVariant[];
  allocations: HyperlabAllocation[];
};

const EMPTY_VARIANTS: HyperlabVariant[] = [];
const EMPTY_FLAGS: HyperlabFlag[] = [];
const EMPTY_ASSIGNMENTS: HyperlabAssignment[] = [];
const EMPTY_DISTRIBUTIONS: HyperlabOtaDistribution[] = [];

export function HyperlabExperimentDetail(props: {
  organizationSlug: string;
  experimentId: string;
  canWrite: boolean;
}) {
  return (
    <HyperlabWorkspaceProvider>
      <HyperlabExperimentDetailConnected {...props} />
    </HyperlabWorkspaceProvider>
  );
}

const HyperlabExperimentDetailConnected = observer(function HyperlabExperimentDetailConnected({
  organizationSlug,
  experimentId,
  canWrite,
}: {
  organizationSlug: string;
  experimentId: string;
  canWrite: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const client = useHyperlabClient();
  const { experiment: experimentStore } = useHyperlabWorkspace();
  const done = useDoneMark();
  const [tab, setTab] = useState("variants");
  // One guard for the page's cards: only one can be active at a time.
  const { leaveGuardDialog, leaveTo } = useUnsavedChangesLeaveGuard(experimentStore.isDirty);

  const detailQuery = useQuery({
    queryKey: hyperlabQueryKeys.experiment(organizationSlug, experimentId),
    queryFn: async () => {
      const response = await client.experiments[":experimentId"].$get({
        param: { organizationSlug, experimentId },
      });
      return readHyperlabJson<ExperimentDetail>(response, intl.formatMessage(messages.loadError));
    },
  });
  const flagsQuery = useHyperlabFlagsQuery(organizationSlug);
  const distributionsQuery = useHyperlabDistributionsQuery(organizationSlug);
  const readinessQuery = useHyperlabReadinessQuery(organizationSlug, experimentId);
  const assignmentsQuery = useQuery({
    queryKey: hyperlabQueryKeys.assignments(organizationSlug),
    queryFn: async () => {
      const response = await client.assignments.$get({ param: { organizationSlug } });
      const body = await readHyperlabJson<{ assignments: HyperlabAssignment[] }>(
        response,
        intl.formatMessage(messages.loadError),
      );
      return body.assignments;
    },
  });

  const experiment = detailQuery.data?.experiment;
  const variants = detailQuery.data?.variants ?? EMPTY_VARIANTS;
  const flags = flagsQuery.data ?? EMPTY_FLAGS;
  const distributions = distributionsQuery.data ?? EMPTY_DISTRIBUTIONS;
  const canEdit = canWrite && experiment?.status !== "archived";
  const isAb = experiment?.kind === "ab";
  const assignmentsByVariant = useMemo(() => {
    const map = new Map<string, HyperlabAssignment[]>();
    for (const assignment of assignmentsQuery.data ?? []) {
      const list = map.get(assignment.variantId) ?? [];
      list.push(assignment);
      map.set(assignment.variantId, list);
    }
    return map;
  }, [assignmentsQuery.data]);

  async function refresh() {
    await Promise.all(
      [
        hyperlabQueryKeys.experiments(organizationSlug),
        hyperlabQueryKeys.experiment(organizationSlug, experimentId),
        hyperlabQueryKeys.readiness(organizationSlug, experimentId),
        hyperlabQueryKeys.activity(organizationSlug, experimentId),
        hyperlabQueryKeys.assignments(organizationSlug),
        hyperlabQueryKeys.flags(organizationSlug),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  }

  const audienceIds = [
    experiment?.audienceId,
    ...variants.map((variant) => variant.audienceId),
  ].filter((id): id is string => Boolean(id));
  const listError = flagsQuery.error ?? assignmentsQuery.error ?? distributionsQuery.error;

  return (
    <>
      <HyperlabExperimentQueryBridge snapshot={detailQuery.data} />
      {leaveGuardDialog}
      <HyperlabPageShell
        testId="page-hyperlab-experiment-detail"
        title={experiment?.name ?? intl.formatMessage(messages.experimentsTitle)}
        backHref={`/org/${organizationSlug}/hyperlab/experiments`}
        actions={
          experiment ? (
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              <HyperlabStatusBadge experiment={experiment} />
              <HyperlabTestVisitorDialog
                organizationSlug={organizationSlug}
                experimentId={experiment.id}
                audienceIds={audienceIds}
              />
              {canWrite ? (
                <HyperlabLifecycleActions
                  organizationSlug={organizationSlug}
                  experiment={experiment}
                  readiness={readinessQuery.data}
                  versionCount={variants.length}
                  hasUnsavedChanges={experimentStore.isDirty}
                  onChanged={async () => {
                    experimentStore.discardChanges();
                    await refresh();
                  }}
                  onDeleted={() => leaveTo(`/org/${organizationSlug}/hyperlab/experiments`)}
                />
              ) : null}
            </Row>
          ) : null
        }
      >
        <Rows spacing="2u">
          {detailQuery.isError ? (
            <HyperlabLoadError
              error={detailQuery.error}
              onRetry={() => void detailQuery.refetch()}
            />
          ) : null}
          {detailQuery.isPending ? <HyperlabLoadingRows /> : null}
          {experiment ? (
            <>
              <TypographyP size="small" tone="subtle">
                {formatScheduleRange(
                  experiment.startAt,
                  experiment.endAt,
                  experiment.timezone || "UTC",
                  intl.locale,
                )}
              </TypographyP>
              {!canWrite || experiment.status === "archived" ? (
                <Alert announce="static">
                  <AlertDescription>
                    <FormattedMessage
                      {...(canWrite
                        ? experimentMessages.archivedNotice
                        : experimentMessages.readOnlyNotice)}
                    />
                  </AlertDescription>
                </Alert>
              ) : null}
              <ExperimentIssues
                organizationSlug={organizationSlug}
                experiment={experiment}
                issues={readinessQuery.data?.issues ?? []}
              />
              {readinessQuery.isError ? (
                <HyperlabLoadError
                  size="compact"
                  error={readinessQuery.error}
                  onRetry={() => void readinessQuery.refetch()}
                />
              ) : null}
              {listError ? (
                <HyperlabLoadError
                  size="compact"
                  error={listError}
                  onRetry={() => {
                    void flagsQuery.refetch();
                    void assignmentsQuery.refetch();
                    void distributionsQuery.refetch();
                  }}
                />
              ) : null}
              {experimentStore.isDirty ? (
                <Row spacing="1u" alignY="center">
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.unsavedChanges} />
                  </TypographyP>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => experimentStore.discardChanges()}
                  >
                    <FormattedMessage {...experimentMessages.discardChanges} />
                  </Button>
                </Row>
              ) : null}
              <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
                <TabsList variant="line">
                  <TabsTrigger value="variants">
                    <FormattedMessage {...experimentMessages.tabVariants} />
                  </TabsTrigger>
                  <TabsTrigger value="traffic">
                    <FormattedMessage {...experimentMessages.tabTraffic} />
                  </TabsTrigger>
                  <TabsTrigger value="activity">
                    <FormattedMessage {...experimentMessages.tabActivity} />
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="variants">
                  <Rows spacing="2u">
                    <HyperlabAllocationBar
                      rolloutPercentage={experiment.rolloutPercentage}
                      variants={variants}
                    />
                    <Row spacing="1.5u" align="spaceBetween" alignY="center">
                      <Row spacing="1u" alignY="center">
                        <TypographyP weight="medium">
                          <FormattedMessage {...messages.variantsTitle} />
                        </TypographyP>
                        {done.markAt()}
                      </Row>
                      {canEdit && isAb ? (
                        <AddVariantDialog
                          organizationSlug={organizationSlug}
                          experimentId={experiment.id}
                          variants={variants}
                          isActive={experiment.status === "active"}
                          onRefresh={refresh}
                          onAdded={(variantId) =>
                            done.show(intl.formatMessage(doneMarkMessages.added), variantId)
                          }
                        />
                      ) : null}
                    </Row>
                    {variants.length === 0 ? (
                      <TypographyP size="small" tone="subtle">
                        <FormattedMessage {...messages.noVariants} />
                      </TypographyP>
                    ) : (
                      variants.map((variant) => (
                        <HyperlabVariantCard
                          key={variant.id}
                          organizationSlug={organizationSlug}
                          variant={variant}
                          flags={flags}
                          assignments={assignmentsByVariant.get(variant.id) ?? EMPTY_ASSIGNMENTS}
                          distributions={distributions}
                          canEdit={canEdit}
                          isAb={isAb}
                          hasSiblings={variants.length > 1}
                          isNew={done.labelAt(variant.id) !== null}
                          onRefresh={refresh}
                          onDeleted={() => done.show(intl.formatMessage(doneMarkMessages.removed))}
                        />
                      ))
                    )}
                    {isAb ? (
                      <HyperlabPackComparison
                        organizationSlug={organizationSlug}
                        variants={variants.map((variant) => ({
                          key: variant.key,
                          isControl: variant.isControl,
                          pack: variant.ota ?? null,
                        }))}
                      />
                    ) : null}
                  </Rows>
                </TabsContent>
                <TabsContent value="traffic">
                  <HyperlabTrafficTab
                    organizationSlug={organizationSlug}
                    experiment={experiment}
                    variants={variants}
                    canEdit={canEdit}
                    onRefresh={refresh}
                  />
                </TabsContent>
                <TabsContent value="activity">
                  <HyperlabExperimentActivity
                    organizationSlug={organizationSlug}
                    experimentId={experiment.id}
                  />
                </TabsContent>
              </Tabs>
            </>
          ) : null}
        </Rows>
      </HyperlabPageShell>
    </>
  );
});

/**
 * Problems matter before a test runs and while it runs: a linked distribution can be revoked or
 * lose a language after activation. An archived or ended one needs nothing fixed.
 */
function ExperimentIssues({
  organizationSlug,
  experiment,
  issues,
}: {
  organizationSlug: string;
  experiment: HyperlabExperiment;
  issues: React.ComponentProps<typeof HyperlabIssues>["issues"];
}) {
  const state = experimentState(experiment);
  if (state === "archived" || state === "ended") {
    return null;
  }
  return (
    <HyperlabIssues
      organizationSlug={organizationSlug}
      issues={issues}
      title={
        state === "draft" ? undefined : <FormattedMessage {...experimentMessages.issuesRunning} />
      }
    />
  );
}

const AddVariantDialog = observer(function AddVariantDialog({
  organizationSlug,
  experimentId,
  variants,
  isActive,
  onRefresh,
  onAdded,
}: {
  organizationSlug: string;
  experimentId: string;
  variants: HyperlabVariant[];
  /** Visitors must not reach a version before it has something to show them. */
  isActive: boolean;
  onRefresh: () => Promise<void>;
  /** Runs once the page has the new version. */
  onAdded: (variantId: string) => void;
}) {
  const intl = useIntl();
  const client = useHyperlabClient();
  const { ui: uiStore } = useHyperlabWorkspace();
  const failure = useHyperlabFailure();
  const addVariant = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const shares = equalVariantRollouts(variants.length + 1);
      const response = await client.experiments[":experimentId"].variants.$post({
        param: { organizationSlug, experimentId },
        json: {
          key: uiStore.variantKey.trim(),
          isControl: variants.length === 0,
          ...(isActive
            ? { rolloutPercentage: 0 }
            : {
                rolloutPercentage: shares[shares.length - 1] ?? 10000,
                siblingRollouts: variants.map((variant, index) => ({
                  variantId: variant.id,
                  rolloutPercentage: shares[index] ?? 0,
                })),
              }),
        },
      });
      return readHyperlabJson<{ variant: HyperlabVariant }>(response, "");
    },
    onSuccess: async ({ variant }) => {
      uiStore.resetAddVariantDialog();
      await onRefresh();
      onAdded(variant.id);
    },
    onError: (error) => failure.show(experimentMessages.addVersionFailed, error),
  });

  return (
    <Dialog
      open={uiStore.addVariantOpen}
      onOpenChange={(open) => {
        uiStore.setAddVariantOpen(open);
        failure.clear();
      }}
    >
      <DialogTrigger render={<Button variant="secondary" />}>
        <PlusIcon data-icon="inline-start" />
        <FormattedMessage {...messages.addVariant} />
      </DialogTrigger>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            addVariant.mutate();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.addVariantTitle} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage
                {...(isActive ? messages.addVariantRunningHint : messages.addVariantDescription)}
              />
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="hyperlab-new-variant-key">
              <FormattedMessage {...messages.variantKeyLabel} />
            </FieldLabel>
            <Input
              id="hyperlab-new-variant-key"
              value={uiStore.variantKey}
              onChange={(event) => uiStore.setVariantKey(event.target.value)}
              placeholder={intl.formatMessage(messages.variantKeyPlaceholder)}
              required
            />
          </Field>
          {failure.notice}
          <DialogFooter>
            <Button
              type="submit"
              pending={addVariant.isPending}
              disabled={!uiStore.variantKey.trim()}
            >
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.addVariant} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
});
