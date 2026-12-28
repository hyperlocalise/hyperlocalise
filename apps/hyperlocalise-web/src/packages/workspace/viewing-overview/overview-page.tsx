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
import type { ReactNode } from "react";
import { ChatCircleIcon, SquaresFourIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Button } from "@/components/ui/button";
import { ItemGroup } from "@/components/ui/item";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { Text } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { ConnectAgentCard } from "@/packages/workspace/connecting-agents/connect-agent-card";
import { DeveloperResources } from "@/packages/workspace/connecting-agents/developer-resources";

import { OverviewAssignmentRows } from "./acting-on-work/assignment-rows";
import {
  OverviewAttentionRows,
  useFailureDismissal,
  type OverviewFailureDismissal,
} from "./acting-on-work/attention-rows";
import { OverviewGetStartedSection } from "./acting-on-work/get-started";
import { OverviewFigures, personalMetrics, teamMetrics } from "./counting-work/overview-figures";
import { OverviewGreeting } from "./greeting-people/overview-greeting";
import { KeptRoom } from "./kept-room";
import { OverviewActivityRow } from "./listing-work/activity-row";
import { OverviewAutomationRow } from "./listing-work/automation-row";
import { OverviewProjectRow } from "./listing-work/project-row";
import { OverviewQueryRow } from "./listing-work/query-row";
import { OverviewFeed, OverviewSectionHeader } from "./listing-work/section";
import type { OverviewProjectItem, OverviewRisk, WorkspaceOverviewSnapshot } from "./overview";
import { countDueAssignments, formatNextDelivery } from "./overview-format";
import type { OverviewJobNames, OverviewLinkRenderer, OverviewLinks } from "./overview-links";
import {
  OVERVIEW_ASSIGNMENT_LIMIT,
  type OverviewAdaptiveState,
  type OverviewMode,
  type OverviewProgressState,
} from "./overview-mode";
import { overviewPageMessages as messages } from "./overview-page.messages";
import { overviewStateMessages as stateMessages } from "./overview-state.messages";

export type { OverviewFailureDismissal };

const PROGRESS_UNAVAILABLE: OverviewProgressState = { status: "unavailable" };

export type OverviewSectionStatus = {
  isLoading?: boolean;
  isError?: boolean;
};

export type OverviewSectionStatuses = {
  metrics?: OverviewSectionStatus;
  activity?: OverviewSectionStatus;
  projects?: OverviewSectionStatus;
  board?: OverviewSectionStatus;
  automations?: OverviewSectionStatus;
};

function resolveSectionStatus(
  section: OverviewSectionStatus | undefined,
  fallbackLoading: boolean,
  fallbackError: boolean,
) {
  return {
    isLoading: section?.isLoading ?? fallbackLoading,
    isError: section?.isError ?? fallbackError,
  };
}

function overviewSubtitle(mode: OverviewMode, now: number, intl: IntlShape): ReactNode {
  switch (mode.kind) {
    case "loading":
      return (
        <span
          aria-hidden
          data-slot="skeleton"
          // oxlint-disable-next-line hyperlocalise/motion-tokens -- Skeleton is a block, and this stands in a sentence.
          className="inline-block h-4 w-64 max-w-full animate-pulse rounded-sm bg-skeleton align-middle"
        />
      );
    case "setup":
      return intl.formatMessage(stateMessages.setupSummary);
    case "caught_up":
      return intl.formatMessage(stateMessages.caughtUpSummary, { count: mode.languageCount });
    case "attention":
      return mode.projectCount === null
        ? intl.formatMessage(stateMessages.attentionSummary, { count: mode.risks.total })
        : intl.formatMessage(stateMessages.attentionSummaryInProjects, {
            items: intl.formatMessage(stateMessages.attentionCount, { count: mode.risks.total }),
            projects: intl.formatMessage(stateMessages.projectCount, { count: mode.projectCount }),
          });
    case "personal": {
      // Part of the work is unknown, so no total is given.
      if (mode.isPartial || mode.isCapped || mode.isOutdated) return null;
      const locales = [...new Set(mode.assignments.flatMap((job) => job.targetLocales))];
      const count = mode.assignments.length;
      const { overdue, dueToday } = countDueAssignments(mode.assignments, now, intl);
      return [
        locales.length === 0
          ? intl.formatMessage(stateMessages.personalSummary, { count })
          : locales.length === 1
            ? intl.formatMessage(stateMessages.personalSummaryLanguage, {
                count,
                language: formatLocaleDisplayName(intl, locales[0]!),
              })
            : intl.formatMessage(stateMessages.personalSummaryLanguages, {
                assignments: intl.formatMessage(stateMessages.assignmentCount, { count }),
                languages: intl.formatMessage(stateMessages.languageCount, {
                  count: locales.length,
                }),
              }),
        overdue > 0 ? intl.formatMessage(stateMessages.personalOverdue, { count: overdue }) : null,
        dueToday > 0
          ? intl.formatMessage(stateMessages.personalDueToday, { count: dueToday })
          : null,
      ]
        .filter(Boolean)
        .join(" ");
    }
    case "default": {
      if (!mode.work) return null;
      const { openJobCount, projectCount, nextDueAt } = mode.work;
      if (openJobCount === 0) return intl.formatMessage(stateMessages.openWorkNone);
      return [
        intl.formatMessage(stateMessages.openWork, {
          jobs: intl.formatMessage(stateMessages.openJobCount, { count: openJobCount }),
          projects: intl.formatMessage(stateMessages.projectCount, { count: projectCount }),
        }),
        nextDueAt ? formatNextDelivery(nextDueAt, now, intl) : null,
      ]
        .filter(Boolean)
        .join(" ");
    }
    default:
      return assertNever(mode);
  }
}

const NO_RISKS: readonly OverviewRisk[] = [];

export function OverviewPage({
  overview,
  adaptive,
  automationsEnabled = false,
  queriesEnabled = true,
  canManageJobs = false,
  isLoading = false,
  isError = false,
  sectionStatus,
  onNewRequest,
  onHideGetStarted,
  failureDismissal,
  qaAttentionCard,
  slackConnectCard,
  metricsBackground,
  links,
  jobNames,
  renderProjectAvatar,
  onOpenProject,
  renderLink,
}: {
  overview: WorkspaceOverviewSnapshot;
  adaptive: OverviewAdaptiveState;
  automationsEnabled?: boolean;
  queriesEnabled?: boolean;
  canManageJobs?: boolean;
  isLoading?: boolean;
  isError?: boolean;
  sectionStatus?: OverviewSectionStatuses;
  onNewRequest: () => void;
  onHideGetStarted?: () => void;
  /** Lets people dismiss a failed job. Left out, failures have no Dismiss button. */
  failureDismissal?: OverviewFailureDismissal;
  qaAttentionCard?: ReactNode;
  slackConnectCard?: ReactNode;
  /** A picture that fills the space behind the numbers. */
  metricsBackground?: ReactNode;
  links: OverviewLinks;
  jobNames: OverviewJobNames;
  renderProjectAvatar: (project: OverviewProjectItem) => ReactNode;
  /** Called when a link to a project is followed. */
  onOpenProject?: (projectId: string) => void;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  const { mode, now } = adaptive;
  const dismissal = useFailureDismissal(
    mode.kind === "attention" ? mode.risks.items : NO_RISKS,
    failureDismissal,
  );
  const showsAttention = mode.kind === "attention" || dismissal.hasDismissed;
  const showsAttentionSection = showsAttention || (mode.kind === "default" && mode.attentionFailed);
  const metricsStatus = resolveSectionStatus(sectionStatus?.metrics, isLoading, isError);
  const automationsMetricVisible =
    automationsEnabled && (metricsStatus.isLoading || overview.metrics.automations !== null);
  const loadingLabel = intl.formatMessage(messages.loadingWorkspaceOverview);
  const errorMessage = intl.formatMessage(messages.overviewLoadError);
  const isPersonal = mode.kind === "personal";
  const isSetup = mode.kind === "setup";

  // Until the state is known, an empty list may still turn out to be a new workspace.
  const feedStatus = (
    section: "activity" | "projects" | "board" | "automations",
    count: number,
  ) => {
    const status = resolveSectionStatus(sectionStatus?.[section], isLoading, isError);
    return {
      id: `overview:${links.jobs}:${section}`,
      isLoading: status.isLoading || (mode.kind === "loading" && count === 0 && !status.isError),
      isError: status.isError,
      isEmpty: count === 0,
      errorMessage,
      loadingLabel,
    };
  };

  const activitySection = (
    <div className="flex w-full min-w-0 flex-col gap-3 lg:w-[420px] lg:shrink-0">
      <OverviewSectionHeader
        label={intl.formatMessage(messages.activityLabel)}
        href={links.jobs}
        hrefLabel={intl.formatMessage(messages.viewJobs)}
        renderLink={renderLink}
      />
      <OverviewFeed
        {...feedStatus("activity", overview.activity.length)}
        emptyMessage={intl.formatMessage(messages.activityEmpty)}
      >
        <ItemGroup frame="outline">
          {overview.activity.map((item) => (
            <OverviewActivityRow
              key={item.id}
              item={item}
              jobNames={jobNames}
              renderLink={renderLink}
            />
          ))}
        </ItemGroup>
      </OverviewFeed>
    </div>
  );

  const projectsSection = (
    <Box
      display="flex"
      width="full"
      minWidth="0"
      flexSize="grow"
      flexDirection="column"
      spacing="1.5u"
    >
      <OverviewSectionHeader
        label={intl.formatMessage(messages.projectsLabel)}
        href={links.projects}
        hrefLabel={intl.formatMessage(messages.viewAll)}
        renderLink={renderLink}
      />
      <OverviewFeed
        {...feedStatus("projects", overview.projects.length)}
        emptyMessage={intl.formatMessage(messages.projectsEmpty)}
      >
        <ItemGroup frame="outline">
          {overview.projects.map((project) => (
            <OverviewProjectRow
              key={project.id}
              project={project}
              avatar={renderProjectAvatar(project)}
              progress={adaptive.progressByProjectId.get(project.id) ?? PROGRESS_UNAVAILABLE}
              assignedCount={
                isPersonal
                  ? mode.assignments.filter((job) => job.projectId === project.id).length
                  : 0
              }
              showAwaitingLanguages={mode.kind === "attention"}
              now={now}
              onOpen={() => onOpenProject?.(project.id)}
              jobNames={jobNames}
              renderLink={renderLink}
            />
          ))}
        </ItemGroup>
      </OverviewFeed>
    </Box>
  );

  const queriesSection =
    queriesEnabled && mode.kind !== "caught_up" ? (
      <Box
        display="flex"
        width="full"
        minWidth="0"
        flexSize="grow"
        flexDirection="column"
        spacing="1.5u"
      >
        <OverviewSectionHeader
          label={intl.formatMessage(messages.boardLabel)}
          href={links.queries}
          hrefLabel={intl.formatMessage(messages.viewBoard)}
          renderLink={renderLink}
        />
        <OverviewFeed
          {...feedStatus("board", overview.board.length)}
          emptyMessage={intl.formatMessage(messages.boardEmpty)}
        >
          {overview.board.map((issue) => (
            <OverviewQueryRow key={issue.id} issue={issue} renderLink={renderLink} />
          ))}
        </OverviewFeed>
      </Box>
    ) : null;

  const automationsSection = automationsEnabled ? (
    <Box
      display="flex"
      width="full"
      minWidth="0"
      flexSize="grow"
      flexDirection="column"
      spacing="1.5u"
    >
      <OverviewSectionHeader
        label={intl.formatMessage(messages.automationsLabel)}
        href={links.automations}
        hrefLabel={intl.formatMessage(messages.viewAutomations)}
        renderLink={renderLink}
      />
      <OverviewFeed
        {...feedStatus("automations", overview.automations.length)}
        emptyMessage={intl.formatMessage(messages.automationsEmpty)}
      >
        <ItemGroup frame="outline">
          {overview.automations.map((run) => (
            <OverviewAutomationRow key={run.id} run={run} renderLink={renderLink} />
          ))}
        </ItemGroup>
      </OverviewFeed>
    </Box>
  ) : null;

  const waitingSection =
    isPersonal && queriesEnabled ? (
      <div className="flex w-full min-w-0 flex-col gap-3 lg:w-[500px] lg:shrink-0">
        <OverviewSectionHeader
          label={intl.formatMessage(stateMessages.waitingLabel)}
          href={links.queries}
          hrefLabel={intl.formatMessage(messages.viewBoard)}
          renderLink={renderLink}
        />
        {adaptive.personal.isError && !adaptive.personal.data ? (
          <LoadError size="compact" title={errorMessage} onRetry={adaptive.retryPersonal} />
        ) : (
          <OverviewFeed
            id={`overview:${links.jobs}:waiting`}
            isLoading={adaptive.personal.isLoading}
            isEmpty={!adaptive.personal.data?.waiting.length}
            emptyMessage={intl.formatMessage(stateMessages.waitingEmpty)}
            errorMessage={errorMessage}
            loadingLabel={loadingLabel}
          >
            {adaptive.personal.data?.waiting.map((issue) => (
              <OverviewQueryRow
                key={issue.id}
                issue={issue}
                askedName={issue.askedName}
                renderLink={renderLink}
              />
            ))}
          </OverviewFeed>
        )}
      </div>
    ) : null;

  const getStarted = mode.kind === "loading" ? null : adaptive.getStarted;
  const getStartedSection = getStarted ? (
    <OverviewGetStartedSection
      getStarted={getStarted}
      projectName={
        overview.projects.find((project) => project.id === getStarted.firstProjectId)?.name ?? null
      }
      links={links}
      onHide={onHideGetStarted}
      renderLink={renderLink}
    />
  ) : null;

  return (
    <PageShell data-testid="page-dashboard">
      <PageHeader
        titleVisibility="visible"
        icon={SquaresFourIcon}
        title={intl.formatMessage(messages.pageTitle)}
        description={overviewSubtitle(mode, now, intl)}
        actions={
          getStarted ? null : (
            <Button type="button" width="full-on-mobile" onClick={onNewRequest}>
              <ChatCircleIcon />
              <FormattedMessage {...messages.newRequest} />
            </Button>
          )
        }
      />

      <Box position="relative">
        <OverviewGreeting adaptive={adaptive} />
        <OverviewFigures
          background={metricsBackground}
          metrics={
            isPersonal && !adaptive.personal.isLoading
              ? personalMetrics(mode, adaptive, queriesEnabled, intl)
              : teamMetrics({
                  overview,
                  adaptive,
                  automationsVisible: automationsMetricVisible,
                  queriesEnabled,
                  intl,
                })
          }
          isLoading={
            isPersonal
              ? adaptive.personal.isLoading
              : metricsStatus.isLoading || (mode.kind === "loading" && mode.holdMetrics)
          }
          isError={isPersonal ? false : metricsStatus.isError}
          loadingLabel={loadingLabel}
          errorMessage={errorMessage}
        />
      </Box>

      {mode.kind === "setup" ? (
        <>
          {getStartedSection}
          <Row tagName="section" spacing="2u" collapseBelow="large">
            <Box flexSize="fill">
              <ConnectAgentCard compact />
            </Box>
            {slackConnectCard}
          </Row>
          <DeveloperResources />
        </>
      ) : null}

      <KeptRoom
        id={`overview:${links.jobs}`}
        isLoading={mode.kind === "loading"}
        isEmpty={!showsAttentionSection && !isPersonal && (isSetup || !getStartedSection)}
      >
        {showsAttentionSection ? (
          <Rows
            tagName="section"
            spacing="1.5u"
            aria-label={intl.formatMessage(stateMessages.attentionLabel)}
          >
            <OverviewSectionHeader
              label={intl.formatMessage(stateMessages.attentionLabel)}
              href={links.jobs}
              hrefLabel={intl.formatMessage(messages.viewJobs)}
              renderLink={renderLink}
            />
            {showsAttention ? (
              <OverviewAttentionRows
                dismissal={dismissal}
                canManageJobs={canManageJobs}
                now={now}
                jobNames={jobNames}
                renderLink={renderLink}
              />
            ) : (
              <LoadError
                size="compact"
                title={intl.formatMessage(stateMessages.attentionError)}
                onRetry={adaptive.retryAttention}
              />
            )}
          </Rows>
        ) : null}

        {isPersonal ? (
          <Rows
            tagName="section"
            spacing="1.5u"
            aria-label={intl.formatMessage(stateMessages.assignedLabel)}
          >
            <OverviewSectionHeader
              label={intl.formatMessage(stateMessages.assignedLabel)}
              href={links.myJobs}
              hrefLabel={intl.formatMessage(stateMessages.viewMyJobs)}
              renderLink={renderLink}
            />
            {mode.assignments.length > 0 ? (
              <OverviewAssignmentRows
                assignments={mode.assignments.slice(0, OVERVIEW_ASSIGNMENT_LIMIT)}
                now={now}
                renderLink={renderLink}
              />
            ) : null}
            {mode.isPartial || mode.isOutdated ? (
              <LoadError
                size="compact"
                title={intl.formatMessage(
                  !mode.isPartial
                    ? stateMessages.assignmentsOutdated
                    : mode.assignments.length > 0
                      ? stateMessages.assignmentsPartial
                      : stateMessages.assignmentsError,
                )}
                onRetry={adaptive.retryAssignments}
              />
            ) : null}
            {mode.isCapped ? (
              <Text size="small" tone="subtle">
                {intl.formatMessage(stateMessages.assignmentsCapped)}
              </Text>
            ) : null}
          </Rows>
        ) : null}
        {isSetup ? null : getStartedSection}
      </KeptRoom>

      {isSetup ? null : (
        <>
          {qaAttentionCard}
          <Row tagName="section" spacing="2u" alignY="start" collapseBelow="large">
            {isPersonal ? waitingSection : activitySection}
            {projectsSection}
          </Row>
          {!isPersonal && (queriesSection || automationsSection) ? (
            <Row tagName="section" spacing="2u" alignY="start" collapseBelow="large">
              {queriesSection}
              {automationsSection}
            </Row>
          ) : null}
        </>
      )}
    </PageShell>
  );
}
