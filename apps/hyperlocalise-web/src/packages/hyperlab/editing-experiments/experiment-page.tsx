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
import { useMemo, useState, type ReactElement, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { LockedNote } from "@/components/ui/locked";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadingFields } from "@/components/ui/loading-shapes";
import { SaveForm } from "@/components/ui/save-form";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TypographyP } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import type { HyperlabAssignment, HyperlabFlag } from "@/packages/hyperlab/editing-flags/flag";
import type {
  HyperlabExperiment,
  HyperlabIssue,
  HyperlabOtaDistribution,
  HyperlabReadiness,
  HyperlabVariant,
} from "@/packages/hyperlab/running-experiments/experiment";
import {
  ExperimentIssues,
  type RenderExperimentLink,
} from "@/packages/hyperlab/running-experiments/experiment-issues";
import { experimentState } from "@/packages/hyperlab/running-experiments/experiment-state";
import type { HyperlabExperimentStore } from "@/packages/hyperlab/running-experiments/experiment-store";
import { HyperlabStatusBadge } from "@/packages/hyperlab/running-experiments/status-badge";
import { formatScheduleRange } from "@/packages/hyperlab/scheduling-experiments/experiment-schedule";
import { HyperlabLoadError } from "@/packages/hyperlab/showing-pages/load-error";
import type { Loaded } from "@/packages/hyperlab/showing-pages/loaded";
import { HyperlabPageShell } from "@/packages/hyperlab/showing-pages/page-shell";
import { HyperlabAllocationBar } from "@/packages/hyperlab/splitting-traffic/allocation-bar";

import { HyperlabLifecycleActions } from "./changing-status/lifecycle-actions";
import { HyperlabTrafficTab } from "./changing-traffic/traffic-tab";
import { AddVariantDialog } from "./changing-variants/add-variant-dialog";
import { HyperlabVariantCard, type RenderPackLink } from "./changing-variants/variant-card";
import type { ExperimentChanges } from "./experiment-changes";
import { useSaveExperiment } from "./saving-changes/use-save-experiment";
import { experimentPageMessages as messages } from "./experiment-page.messages";

const EMPTY_VARIANTS: HyperlabVariant[] = [];

const EMPTY_FLAGS: HyperlabFlag[] = [];

const EMPTY_ASSIGNMENTS: HyperlabAssignment[] = [];

const EMPTY_DISTRIBUTIONS: HyperlabOtaDistribution[] = [];

type ExperimentDetail = { experiment: HyperlabExperiment; variants: HyperlabVariant[] };

/** One experiment: its versions, who sees them and how many, and what happened to it. */
export const HyperlabExperimentPage = observer(function HyperlabExperimentPage({
  store,
  changes,
  detail,
  readiness,
  flags: loadedFlags,
  assignments,
  distributions: loadedDistributions,
  audiences,
  canWrite,
  onReload,
  onCheckReadiness,
  onDeleted,
  visitorTest,
  packComparison,
  activity,
  renderIssueLink,
  renderPackLink,
  renderAudienceLink,
}: {
  /** The unsaved changes of every card. */
  store: HyperlabExperimentStore;
  changes: ExperimentChanges;
  detail: Loaded<ExperimentDetail>;
  readiness: Loaded<HyperlabReadiness>;
  flags: Loaded<HyperlabFlag[]>;
  /** The flags of every version, of other experiments too. */
  assignments: Loaded<HyperlabAssignment[]>;
  distributions: Loaded<HyperlabOtaDistribution[]>;
  audiences: readonly HyperlabAudience[];
  canWrite: boolean;
  /** Loads everything on the page again. Resolves once it is there. */
  onReload: () => Promise<unknown>;
  onCheckReadiness: () => void;
  onDeleted: () => void;
  /** Checks what one visitor gets. */
  visitorTest: ReactNode;
  /** The strings of the versions side by side, for an A/B test. */
  packComparison: ReactNode;
  /** Only shown, and so only loaded, on its own tab. */
  activity: ReactNode;
  renderIssueLink: RenderExperimentLink;
  renderPackLink: RenderPackLink;
  renderAudienceLink: (audienceId: string) => ReactElement;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const [tab, setTab] = useState("variants");

  const experiment = detail.data?.experiment;
  const variants = detail.data?.variants ?? EMPTY_VARIANTS;
  const flags = loadedFlags.data ?? EMPTY_FLAGS;
  const distributions = loadedDistributions.data ?? EMPTY_DISTRIBUTIONS;
  const canEdit = canWrite && experiment?.status !== "archived";
  const isAb = experiment?.kind === "ab";
  const assignmentsByVariant = useMemo(() => {
    const map = new Map<string, HyperlabAssignment[]>();
    for (const assignment of assignments.data ?? []) {
      const list = map.get(assignment.variantId) ?? [];
      list.push(assignment);
      map.set(assignment.variantId, list);
    }
    return map;
  }, [assignments.data]);

  const { save, failure, done: saved } = useSaveExperiment(store, changes, onReload);
  const mistakes = { variants: store.versionMistakes, traffic: store.trafficMistakes };

  const lists = [loadedFlags, assignments, loadedDistributions];
  const failedList = lists.find((list) => list.error !== null);

  return (
    <HyperlabPageShell
      testId="page-hyperlab-experiment-detail"
      isDetail
      title={experiment?.name ?? intl.formatMessage(messages.experimentsTitle)}
      controls={
        experiment ? (
          <>
            <HyperlabStatusBadge experiment={experiment} />
            {visitorTest}
          </>
        ) : null
      }
      actions={
        experiment && canWrite ? (
          <HyperlabLifecycleActions
            changes={changes}
            experiment={experiment}
            readiness={readiness.data}
            versionCount={variants.length}
            hasUnsavedChanges={store.isDirty}
            onChanged={async () => {
              failure.clear();
              store.discardChanges();
              await onReload();
            }}
            onDeleted={onDeleted}
            onCheckReadiness={onCheckReadiness}
            renderIssueLink={renderIssueLink}
          />
        ) : null
      }
    >
      <Box maxWidth="article">
        <SaveForm
          spacing="2u"
          changes={store.changed.size}
          isWrong={mistakes.variants + mistakes.traffic > 0}
          mistakesElsewhere={
            (tab === "variants" ? 0 : mistakes.variants) +
            (tab === "traffic" ? 0 : mistakes.traffic)
          }
          onWrong={() => {
            if (
              tab === "traffic"
                ? mistakes.traffic === 0
                : tab !== "variants" || mistakes.variants === 0
            ) {
              setTab(mistakes.variants > 0 ? "variants" : "traffic");
            }
          }}
          onSave={() => save.start(undefined)}
          onDiscard={() => {
            failure.clear();
            store.discardChanges();
          }}
          pending={save.isPending}
          done={saved.labelAt()}
          failure={failure.notice}
        >
          {detail.error ? (
            <HyperlabLoadError error={detail.error} onRetry={detail.onRetry} />
          ) : null}
          {detail.isPending ? <LoadingFields fields={5} /> : null}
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
                canWrite ? (
                  <LockedNote
                    kind="locked"
                    title={<FormattedMessage {...messages.archivedNoticeTitle} />}
                  >
                    <FormattedMessage {...messages.archivedNotice} />
                  </LockedNote>
                ) : (
                  <LockedNote kind="viewOnly">
                    <FormattedMessage {...messages.readOnlyNotice} />
                  </LockedNote>
                )
              ) : null}
              <OpenProblems
                renderIssueLink={renderIssueLink}
                experiment={experiment}
                issues={readiness.data?.issues ?? []}
              />
              {readiness.error ? (
                <HyperlabLoadError
                  size="compact"
                  error={readiness.error}
                  onRetry={readiness.onRetry}
                />
              ) : null}
              {failedList ? (
                <HyperlabLoadError
                  size="compact"
                  error={failedList.error}
                  onRetry={() => lists.forEach((list) => list.onRetry())}
                />
              ) : null}
              <Tabs value={tab} onValueChange={(value) => setTab(String(value))}>
                <TabsList variant="line">
                  <TabsTrigger value="variants">
                    <FormattedMessage {...messages.tabVariants} />
                  </TabsTrigger>
                  <TabsTrigger value="traffic">
                    <FormattedMessage {...messages.tabTraffic} />
                  </TabsTrigger>
                  <TabsTrigger value="activity">
                    <FormattedMessage {...messages.tabActivity} />
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="variants">
                  <Box paddingTop="1u">
                    <Rows spacing="4u">
                      <Rows spacing="2u">
                        {/* The tab says it for people who see the page. */}
                        <VisuallyHidden tagName="h2">
                          <FormattedMessage {...messages.variantsTitle} />
                        </VisuallyHidden>
                        <HyperlabAllocationBar
                          rolloutPercentage={experiment.rolloutPercentage}
                          variants={variants}
                        />
                        {variants.length === 0 ? (
                          <TypographyP size="small" tone="subtle">
                            <FormattedMessage {...messages.noVariants} />
                          </TypographyP>
                        ) : (
                          <ViewOnlyFields when={!canEdit}>
                            {variants.map((variant) => (
                              <HyperlabVariantCard
                                key={variant.id}
                                store={store}
                                changes={changes}
                                renderPackLink={renderPackLink}
                                variant={variant}
                                flags={flags}
                                assignments={
                                  assignmentsByVariant.get(variant.id) ?? EMPTY_ASSIGNMENTS
                                }
                                distributions={distributions}
                                canEdit={canEdit}
                                isAb={isAb}
                                hasSiblings={variants.length > 1}
                                isNew={done.labelAt(variant.id) !== null}
                                onReload={onReload}
                                onDeleted={() =>
                                  done.show(intl.formatMessage(doneMarkMessages.removed))
                                }
                              />
                            ))}
                          </ViewOnlyFields>
                        )}
                        <Row spacing="1u" alignY="center">
                          {canEdit && isAb ? (
                            <AddVariantDialog
                              variants={variants}
                              isActive={experiment.status === "active"}
                              onAdd={(variant) => changes.addVariant(variant)}
                              onReload={onReload}
                              onAdded={(variantId) =>
                                done.show(intl.formatMessage(doneMarkMessages.added), variantId)
                              }
                            />
                          ) : null}
                          {done.markAt()}
                        </Row>
                      </Rows>
                      {isAb ? packComparison : null}
                    </Rows>
                  </Box>
                </TabsContent>
                <TabsContent value="traffic">
                  <Box paddingTop="1u">
                    <ViewOnlyFields when={!canEdit}>
                      <HyperlabTrafficTab
                        store={store}
                        audiences={audiences}
                        renderAudienceLink={renderAudienceLink}
                        experiment={experiment}
                        variants={variants}
                        canEdit={canEdit}
                      />
                    </ViewOnlyFields>
                  </Box>
                </TabsContent>
                <TabsContent value="activity">
                  <Box paddingTop="1u">{activity}</Box>
                </TabsContent>
              </Tabs>
            </>
          ) : null}
        </SaveForm>
      </Box>
    </HyperlabPageShell>
  );
});

/**
 * Problems matter before a test runs and while it runs: a linked distribution can be revoked or
 * lose a language after activation. An archived or ended one needs nothing fixed.
 */
function OpenProblems({
  renderIssueLink,
  experiment,
  issues,
}: {
  renderIssueLink: RenderExperimentLink;
  experiment: HyperlabExperiment;
  issues: readonly HyperlabIssue[];
}) {
  const state = experimentState(experiment);
  if (state === "archived" || state === "ended") {
    return null;
  }
  return (
    <ExperimentIssues
      renderExperimentLink={renderIssueLink}
      issues={issues}
      title={state === "draft" ? undefined : <FormattedMessage {...messages.issuesRunning} />}
    />
  );
}
