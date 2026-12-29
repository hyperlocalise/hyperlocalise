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
import { ListEnd } from "@/components/ui/list-end";
import { useLoadingRows } from "@/lib/primitives/last-visit/use-last-visit";
import { NoValue } from "@/components/ui/no-value";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { RelativeTime } from "@/components/ui/relative-time";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, TypographyP } from "@/components/ui/typography";
import { NothingFound, type NothingFoundSearch } from "@/components/ui/nothing-found";
import { SearchMatch, SearchMatchProvider } from "@/components/ui/search-match";
import { wordsMatcher } from "@/components/ui/search-match-ranges";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";

import { AutomationIconTile } from "./automation-icon-tile";
import { automationListMessages as messages } from "./automation-list.messages";
import { AUTOMATION_TYPE_ICONS } from "./automation-type-icon";
import {
  resolveAutomationProjectLabel,
  type AutomationLinkRenderer,
  type AutomationStatus,
  type AutomationType,
  type ProjectNames,
  type TrackedAutomation,
} from "./tracked-automation";

const AUTOMATION_LIST_GRID_CLASS =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 sm:grid-cols-[minmax(0,1fr)_6rem_5.5rem_8rem]";
/** The workspace list adds a Project column after the name; a project's own list does not. */
const AUTOMATION_LIST_GRID_WITH_PROJECT_CLASS =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)_6rem_5.5rem_8rem]";

const STATUS_MESSAGES: Record<AutomationStatus, MessageDescriptor> = {
  active: messages.statusActive,
  paused: messages.statusPaused,
  draft: messages.statusDraft,
};

const STATUS_KINDS: Record<AutomationStatus, StatusKind> = {
  active: "done",
  paused: "stopped",
  draft: "queued",
};

function AutomationListSkeleton({ showProject, rows }: { showProject: boolean; rows: number }) {
  const intl = useIntl();
  const gridClass = showProject
    ? AUTOMATION_LIST_GRID_WITH_PROJECT_CLASS
    : AUTOMATION_LIST_GRID_CLASS;

  return (
    <Box
      role="status"
      aria-busy="true"
      aria-label={intl.formatMessage(messages.loadingAutomations)}
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className={`${gridClass} border-b border-border px-4 py-4 last:border-b-0`}
        >
          <Row spacing="1.5u" alignY="center" width="auto" minWidth="0">
            <Skeleton shape="tile" size={7} fixed />
            <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="1u">
              <Skeleton shape="round" height={4} width="3/5" />
              <Skeleton shape="round" height={3} width="2/5" />
            </Box>
          </Row>
          {showProject ? <Skeleton shape="round" height={4} width={20} hideBelow="small" /> : null}
          <Skeleton shape="round" height={5} width={16} hideBelow="small" />
          <Skeleton shape="round" height={5} width={14} />
          <Skeleton shape="round" height={4} width={12} hideBelow="small" />
        </div>
      ))}
    </Box>
  );
}

function AutomationTypeLabel({ type }: { type: AutomationType }) {
  const TypeIcon = AUTOMATION_TYPE_ICONS[type];

  return (
    <Box
      tagName="span"
      display="inline-flex"
      alignY="center"
      spacing="1u"
      textSize="small"
      textTone="subtle"
    >
      <TypeIcon className="size-4 shrink-0" />
      <FormattedMessage {...(type === "agent" ? messages.typeAgent : messages.typeWorkflow)} />
    </Box>
  );
}

function AutomationProjectCell({
  automation,
  projectNames,
}: {
  automation: TrackedAutomation;
  projectNames: ProjectNames;
}) {
  const intl = useIntl();
  const label = resolveAutomationProjectLabel(automation, projectNames);

  switch (label.kind) {
    case "project":
      return (
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <Text tagName="span" display="block" lineClamp={1} size="small" tone="content" />
            }
          >
            {label.name}
          </TooltipTrigger>
          <TooltipContent>{label.name}</TooltipContent>
        </Tooltip>
      );
    case "workspace":
      return (
        <Text tagName="span" display="block" lineClamp={1} size="small" tone="subtle">
          <FormattedMessage {...messages.projectWorkspace} />
        </Text>
      );
    case "unknown":
      return <NoValue label={intl.formatMessage(messages.projectUnknown)} />;
    case "loading":
      return <Skeleton shape="round" height={4} width={20} />;
    default:
      return assertNever(label);
  }
}

function AutomationStatusBadge({ status }: { status: AutomationStatus }) {
  return (
    <StatusBadge status={STATUS_KINDS[status]}>
      <FormattedMessage {...STATUS_MESSAGES[status]} />
    </StatusBadge>
  );
}

function LastRun({ automation, now }: { automation: TrackedAutomation; now?: number }) {
  const intl = useIntl();
  const { lastRun } = automation;

  if (!lastRun) {
    return <NoValue label={intl.formatMessage(messages.lastRunUnavailable)} />;
  }
  if (lastRun.status === "queued" || lastRun.status === "running") {
    return <FormattedMessage {...messages.lastRunRunning} />;
  }
  if (!lastRun.at) {
    return <FormattedMessage {...messages.lastRunNever} />;
  }

  const time = <RelativeTime value={lastRun.at} format="compact" now={now} />;
  if (lastRun.status === "failed") {
    return (
      <Text tagName="span" weight="medium" tone="critical" size="inherit">
        <FormattedMessage {...messages.lastRunFailed} values={{ time }} />
      </Text>
    );
  }

  return time;
}

/** Agents and workflows in one list, with where each one stands and when it last ran. */
export function AutomationList({
  automations,
  projectNames,
  showProject,
  isLoading,
  error,
  nothingFound,
  renderLink,
  now,
}: {
  automations: readonly TrackedAutomation[];
  projectNames?: ProjectNames;
  /** Adds a Project column, for a list with automations of more than one project. */
  showProject: boolean;
  isLoading: boolean;
  error?: unknown;
  /** Offered when no automation matches. Leave it out when nothing is filtered. */
  /** What was searched for, and the ways out when it leaves no automation. */
  nothingFound?: NothingFoundSearch;
  renderLink: AutomationLinkRenderer;
  now?: number;
}) {
  const intl = useIntl();
  const loadingRows = useLoadingRows(
    showProject ? "automations" : "project-automations",
    isLoading || error ? null : automations.length,
  );
  const gridClass = showProject
    ? AUTOMATION_LIST_GRID_WITH_PROJECT_CLASS
    : AUTOMATION_LIST_GRID_CLASS;

  return (
    <SearchMatchProvider matcher={wordsMatcher(nothingFound?.query ?? "")}>
      <Box borderRadius="panel" border="standard">
        <div
          className={`${gridClass} hidden border-b border-border px-4 py-3 text-xs font-medium text-muted-foreground sm:grid`}
        >
          <Text tagName="span" size="inherit">
            <FormattedMessage {...messages.columnAutomation} />
          </Text>
          {showProject ? (
            <Text tagName="span" size="inherit">
              <FormattedMessage {...messages.columnProject} />
            </Text>
          ) : null}
          <Text tagName="span" size="inherit">
            <FormattedMessage {...messages.columnType} />
          </Text>
          <Text tagName="span" size="inherit">
            <FormattedMessage {...messages.columnStatus} />
          </Text>
          <Text tagName="span" size="inherit">
            <FormattedMessage {...messages.columnLastRun} />
          </Text>
        </div>
        {isLoading ? (
          <AutomationListSkeleton showProject={showProject} rows={loadingRows} />
        ) : error ? (
          <Box display="flex" flexDirection="column" spacing="0.5u" paddingX="2u" paddingY="5u">
            <TypographyP tone="critical" size="small" weight="medium">
              <FormattedMessage {...messages.loadError} />
            </TypographyP>
            <TypographyP size="xsmall" tone="subtle">
              {error instanceof Error
                ? error.message
                : intl.formatMessage(messages.loadErrorFallback)}
            </TypographyP>
          </Box>
        ) : automations.length === 0 ? (
          <NothingFound things="automations" {...nothingFound} />
        ) : (
          <Rows spacing="0" dividers>
            {automations.map((automation) => (
              <Box key={`${automation.type}:${automation.id}`} data-list-row={automation.id}>
                {renderLink({
                  href: automation.href,
                  className: cn(gridClass, "px-4 py-4 transition-colors hover:bg-accent-muted"),
                  children: (
                    <>
                      <Row spacing="1.5u" alignY="center" width="auto" minWidth="0">
                        <AutomationIconTile colorSeed={automation.id}>
                          {automation.triggerIcon}
                        </AutomationIconTile>
                        <Box minWidth="0">
                          <Text lineClamp={1} size="small" weight="medium">
                            <SearchMatch text={automation.name} />
                          </Text>
                          <Text lineClamp={1} size="xsmall" tone="subtle">
                            {automation.summary}
                          </Text>
                        </Box>
                      </Row>
                      {showProject ? (
                        <Box tagName="span" minWidth="0" hideBelow="small" display="block">
                          <AutomationProjectCell
                            automation={automation}
                            projectNames={projectNames}
                          />
                        </Box>
                      ) : null}
                      <Box tagName="span" hideBelow="small" display="block">
                        <AutomationTypeLabel type={automation.type} />
                      </Box>
                      <Text tagName="span" size="inherit">
                        <AutomationStatusBadge status={automation.status} />
                      </Text>
                      <Box
                        tagName="span"
                        textSize="small"
                        textTone="subtle"
                        hideBelow="small"
                        display="block"
                      >
                        <LastRun automation={automation} now={now} />
                      </Box>
                    </>
                  ),
                })}
              </Box>
            ))}
          </Rows>
        )}
      </Box>
      {isLoading || error ? null : <ListEnd things="automations" shown={automations.length} />}
    </SearchMatchProvider>
  );
}
