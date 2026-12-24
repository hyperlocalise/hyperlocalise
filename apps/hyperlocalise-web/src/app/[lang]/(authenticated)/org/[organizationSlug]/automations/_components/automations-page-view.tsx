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
import {
  ArrowsClockwiseIcon,
  ClockIcon,
  FlowArrowIcon,
  GithubLogoIcon,
  GoogleDriveLogoIcon,
  HandTapIcon,
  PlusIcon,
  UploadSimpleIcon,
  WebhooksLogoIcon,
  type Icon,
} from "@phosphor-icons/react";
import { AutomationsIcon, ChatIcon, ProjectsIcon } from "@/components/ui/app-icons";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { buildAutomationsPath } from "@/components/app-shell/navigation-config";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Text, TypographyP } from "@/components/ui/typography";
import {
  ViewToolbarActiveFilters,
  ViewToolbarFilterMenu,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { activeFiltersOf } from "@/components/ui/view-toolbar-filter-values";
import {
  isContentSyncAutomation,
  type WorkspaceAutomationRecord,
  type WorkspaceAutomationTriggerConfig,
} from "@/lib/agents/workspace-automation-types";
import type { AiFeaturesAccessStatus } from "@/lib/billing/use-ai-features-access";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";
import type { VisualWorkflowRecord } from "@/lib/visual-workflows/visual-workflow-types";

import { PageHeader } from "@/components/ui/page-header";
import { SearchField } from "@/components/ui/search-field";
import { RelativeTime } from "@/components/ui/relative-time";
import { PageShell } from "@/components/ui/page-shell";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { AutomationAssistantPrompt } from "./automation-assistant-prompt";
import { AutomationIconTile } from "./automation-icon-tile";
import {
  defaultRenderAutomationLink,
  type AutomationsLinkRenderer,
} from "./automation-template-card";
import type { GithubAutoReviewSettingsDto, GithubAutoReviewSettingsWrite } from "./automations-api";
import { AutomationsEmptyState } from "./automations-empty-state";
import { automationsPageViewMessages } from "./automations-page-view.messages";
import {
  filterAutomationListItems,
  resolveAgentAutomationSummary,
  resolveAutomationListCounts,
  resolveAutomationProjectLabel,
  resolveAutomationListItems,
  resolveVisualWorkflowSummary,
  resolveVisualWorkflowTriggerKind,
  type AutomationListFilters,
  type AutomationListItem,
  type AutomationListStatus,
  type AutomationListType,
  type VisualWorkflowTriggerKind,
} from "./automations-page-view-model";
import { GithubAutoReviewRow } from "./github-auto-review-card";

const AUTOMATION_LIST_GRID_CLASS =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 sm:grid-cols-[minmax(0,1fr)_6rem_5.5rem_8rem]";
/** The workspace list adds a Project column after the name; a project's own list does not. */
const AUTOMATION_LIST_GRID_WITH_PROJECT_CLASS =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)_6rem_5.5rem_8rem]";

const EMPTY_FILTERS: AutomationListFilters = { status: "all", type: "all", query: "" };

const STATUS_FILTER_MESSAGES: Record<AutomationListFilters["status"], MessageDescriptor> = {
  all: automationsPageViewMessages.filterAll,
  active: automationsPageViewMessages.statusActive,
  paused: automationsPageViewMessages.statusPaused,
  draft: automationsPageViewMessages.statusDraft,
};

const STATUS_MESSAGES: Record<AutomationListStatus, MessageDescriptor> = {
  active: automationsPageViewMessages.statusActive,
  paused: automationsPageViewMessages.statusPaused,
  draft: automationsPageViewMessages.statusDraft,
};

const STATUS_KINDS: Record<AutomationListStatus, StatusKind> = {
  active: "done",
  paused: "stopped",
  draft: "queued",
};

type AutomationFilterField = "type" | "project";

const WORKSPACE_VALUE = "workspace";

/** The filters in the menu. The status has its own buttons above the list, with a count each. */
function filterCategories(
  intl: IntlShape,
  items: readonly AutomationListItem[],
  projectNames: ReadonlyMap<string, string> | undefined,
  offersType: boolean,
): ViewToolbarFilterCategory<AutomationFilterField>[] {
  // Only projects that have an automation, as any other would empty the list.
  const projects = [...new Set(items.map((item) => item.projectId))].flatMap((projectId) => {
    const label = projectId ? projectNames?.get(projectId) : undefined;
    return projectId && label ? [{ value: projectId, label }] : [];
  });
  return [
    {
      id: "project",
      label: intl.formatMessage(automationsPageViewMessages.columnProject),
      icon: <ProjectsIcon className="size-4" aria-hidden />,
      choice: "one",
      loading: projectNames === undefined,
      options: [
        {
          value: WORKSPACE_VALUE,
          label: intl.formatMessage(automationsPageViewMessages.projectWorkspace),
        },
        ...projects.toSorted((left, right) => left.label.localeCompare(right.label)),
      ],
    },
    ...(offersType
      ? [
          {
            id: "type" as const,
            label: intl.formatMessage(automationsPageViewMessages.filterTypeLabel),
            icon: <AutomationsIcon className="size-4" aria-hidden />,
            choice: "one" as const,
            options: [
              {
                value: "agent",
                label: intl.formatMessage(automationsPageViewMessages.typeAgent),
                icon: <UnicornIcon className="size-4" />,
              },
              {
                value: "workflow",
                label: intl.formatMessage(automationsPageViewMessages.typeWorkflow),
                icon: <FlowArrowIcon className="size-4" aria-hidden />,
              },
            ],
          },
        ]
      : []),
  ];
}

/** The same icons the trigger menu in the editor uses. */
const TRIGGER_MODE_ICONS: Record<WorkspaceAutomationTriggerConfig["mode"], Icon> = {
  manual: HandTapIcon,
  scheduled: ClockIcon,
  github: GithubLogoIcon,
  contentful: WebhooksLogoIcon,
  source_upload: UploadSimpleIcon,
  web_chat: ChatIcon,
  google_drive: GoogleDriveLogoIcon,
};

const WORKFLOW_TRIGGER_ICONS: Record<VisualWorkflowTriggerKind, Icon> = {
  "trigger.manual": HandTapIcon,
  "trigger.scheduled": ClockIcon,
  "trigger.github": GithubLogoIcon,
  "trigger.source_upload": UploadSimpleIcon,
  "trigger.webhook": WebhooksLogoIcon,
  "trigger.job_changed": ArrowsClockwiseIcon,
};

export const AUTOMATION_TYPE_ICONS: Record<AutomationListType, Icon> = {
  agent: UnicornIcon,
  workflow: FlowArrowIcon,
};

function AutomationListSkeleton({ showProject }: { showProject: boolean }) {
  const intl = useIntl();
  const gridClass = showProject
    ? AUTOMATION_LIST_GRID_WITH_PROJECT_CLASS
    : AUTOMATION_LIST_GRID_CLASS;

  return (
    <Box
      role="status"
      aria-busy="true"
      aria-label={intl.formatMessage(automationsPageViewMessages.loadingAutomations)}
    >
      {Array.from({ length: 5 }).map((_, index) => (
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

export type AutomationsActionLinkRenderer = (props: {
  href: string;
  children: ReactNode;
  kind?: "header" | "secondary";
}) => ReactNode;

export const AUTOMATIONS_ACTION_LINK_BUTTON_PROPS = {
  header: {},
  secondary: { variant: "outline" },
} as const;

function defaultRenderActionLink({
  href,
  children,
  kind = "header",
}: Parameters<AutomationsActionLinkRenderer>[0]) {
  return (
    <Button render={<OrgNavLink href={href} />} {...AUTOMATIONS_ACTION_LINK_BUTTON_PROPS[kind]}>
      {children}
    </Button>
  );
}

function AutomationRowTriggerIcon({ item }: { item: AutomationListItem }) {
  let TriggerIcon: Icon;
  if (item.type === "workflow") {
    const triggerKind = resolveVisualWorkflowTriggerKind(item.workflow);
    TriggerIcon = triggerKind ? WORKFLOW_TRIGGER_ICONS[triggerKind] : AutomationsIcon;
  } else if (isContentSyncAutomation(item.automation)) {
    TriggerIcon = ArrowsClockwiseIcon;
  } else {
    TriggerIcon = TRIGGER_MODE_ICONS[item.automation.triggerConfig.mode];
  }

  return (
    <AutomationIconTile colorSeed={item.id}>
      <TriggerIcon aria-hidden className="size-4" />
    </AutomationIconTile>
  );
}

function AutomationTypeLabel({ type }: { type: AutomationListType }) {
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
      <TypeIcon className="size-3.5 shrink-0" />
      <FormattedMessage
        {...(type === "agent"
          ? automationsPageViewMessages.typeAgent
          : automationsPageViewMessages.typeWorkflow)}
      />
    </Box>
  );
}

function AutomationProjectCell({
  item,
  projectNames,
}: {
  item: AutomationListItem;
  projectNames: ReadonlyMap<string, string> | undefined;
}) {
  const intl = useIntl();
  const label = resolveAutomationProjectLabel(item, projectNames);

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
          <FormattedMessage {...automationsPageViewMessages.projectWorkspace} />
        </Text>
      );
    case "unknown":
      return (
        <Text
          role="img"
          tagName="span"
          size="small"
          tone="subtle"
          aria-label={intl.formatMessage(automationsPageViewMessages.projectUnknown)}
        >
          —
        </Text>
      );
    case "loading":
      return <Skeleton shape="round" height={4} width={20} />;
    default:
      return assertNever(label);
  }
}

function AutomationStatusBadge({ status }: { status: AutomationListStatus }) {
  return (
    <StatusBadge status={STATUS_KINDS[status]}>
      <FormattedMessage {...STATUS_MESSAGES[status]} />
    </StatusBadge>
  );
}

function AgentLastRun({
  automation,
  now,
}: {
  automation: WorkspaceAutomationRecord;
  now?: number;
}) {
  if (automation.lastRunStatus === "queued" || automation.lastRunStatus === "running") {
    return <FormattedMessage {...automationsPageViewMessages.lastRunRunning} />;
  }
  if (!automation.lastRunAt) {
    return <FormattedMessage {...automationsPageViewMessages.lastRunNever} />;
  }

  const time = <RelativeTime value={automation.lastRunAt} format="compact" now={now} />;
  if (automation.lastRunStatus === "failed") {
    return (
      <Text tagName="span" weight="medium" tone="critical" size="inherit">
        <FormattedMessage {...automationsPageViewMessages.lastRunFailed} values={{ time }} />
      </Text>
    );
  }

  return time;
}

function AutomationLastRun({ item, now }: { item: AutomationListItem; now?: number }) {
  const intl = useIntl();

  if (item.type === "agent") {
    return <AgentLastRun automation={item.automation} now={now} />;
  }

  // The workflow list does not carry runs yet; they are on the workflow's canvas.
  return (
    <Text
      role="img"
      tagName="span"
      size="inherit"
      aria-label={intl.formatMessage(automationsPageViewMessages.lastRunUnavailable)}
    >
      —
    </Text>
  );
}

function resolveAutomationItemHref(
  item: AutomationListItem,
  organizationSlug: string,
  automationsBasePath: string,
) {
  return item.type === "workflow"
    ? `${buildAutomationsPath(organizationSlug)}/visual-workflows/${item.id}`
    : `${automationsBasePath}/${item.id}`;
}

/** When, Do, Using: the three parts every automation has, shown to a workspace with none yet. */
/**
 * What the page needs to offer the setup assistant. With it, a workspace with no automations can
 * describe its first one right on this page.
 */
export type AutomationsPageAssistant = {
  aiFeaturesStatus: AiFeaturesAccessStatus;
  /** The request was sent and the setup page is opening. */
  pending: boolean;
  onSubmitPrompt: (text: string) => void;
};

export function AutomationsPageView({
  organizationSlug,
  projectId,
  automations,
  visualWorkflows = [],
  workflowsAvailable = false,
  projectNames,
  initialTypeFilter = "all",
  assistant,
  isLoading,
  error,
  now,
  autoReview,
  autoReviewLoading = false,
  autoReviewError,
  autoReviewSaving = false,
  onSaveAutoReview,
  renderSavedViews,
  renderAutomationLink = defaultRenderAutomationLink,
  renderActionLink = defaultRenderActionLink,
}: {
  organizationSlug: string;
  projectId?: string;
  automations: WorkspaceAutomationRecord[];
  visualWorkflows?: VisualWorkflowRecord[];
  /** Whether this person can see workflows, so the list offers to filter by type. */
  workflowsAvailable?: boolean;
  /** Project names by id for the workspace list's Project column; undefined while loading. */
  projectNames?: ReadonlyMap<string, string>;
  initialTypeFilter?: AutomationListFilters["type"];
  assistant?: AutomationsPageAssistant;
  isLoading: boolean;
  error?: unknown;
  now?: number;
  autoReview?: GithubAutoReviewSettingsDto | null;
  autoReviewLoading?: boolean;
  autoReviewError?: unknown;
  autoReviewSaving?: boolean;
  onSaveAutoReview?: (input: GithubAutoReviewSettingsWrite) => Promise<void>;
  /** The person's saved views, above the list and its filters. */
  renderSavedViews?: (list: {
    filters: AutomationListFilters;
    onOpen: (filters: AutomationListFilters) => void;
  }) => ReactNode;
  renderAutomationLink?: AutomationsLinkRenderer;
  renderActionLink?: AutomationsActionLinkRenderer;
}) {
  const intl = useIntl();
  const [filters, setFilters] = useState<AutomationListFilters>({
    ...EMPTY_FILTERS,
    type: initialTypeFilter,
  });
  const automationsBasePath = buildAutomationsPath(organizationSlug, { projectId });
  const createHref = `${automationsBasePath}/create`;

  const items = useMemo(
    () => resolveAutomationListItems(automations, visualWorkflows, projectId),
    [automations, projectId, visualWorkflows],
  );
  const counts = useMemo(() => resolveAutomationListCounts(items), [items]);
  const visibleItems = useMemo(
    () => filterAutomationListItems(items, filters, projectNames),
    [filters, items, projectNames],
  );
  const showProject = !projectId;
  const listGridClass = showProject
    ? AUTOMATION_LIST_GRID_WITH_PROJECT_CLASS
    : AUTOMATION_LIST_GRID_CLASS;
  const statusFilters = (["all", "active", "paused", "draft"] as const).filter(
    // A saved view can ask for drafts when there are none.
    (status) => status !== "draft" || counts.draft > 0 || filters.status === "draft",
  );
  const categories = filterCategories(intl, items, projectNames, workflowsAvailable);
  const selectedValues = {
    type: filters.type === "all" ? [] : [filters.type],
    project: filters.projectId === undefined ? [] : [filters.projectId ?? WORKSPACE_VALUE],
  };
  const activeFilters = showProject ? activeFiltersOf(categories, selectedValues) : [];
  const setFilter = (field: AutomationFilterField, value: string | null) =>
    setFilters((current) =>
      field === "type"
        ? { ...current, type: (value ?? "all") as AutomationListFilters["type"] }
        : {
            ...current,
            projectId: value === null ? undefined : value === WORKSPACE_VALUE ? null : value,
          },
    );
  const onToggleValue = (field: AutomationFilterField, value: string) =>
    setFilter(field, selectedValues[field][0] === value ? null : value);
  const isEmpty = !isLoading && !error && items.length === 0;
  const filtersApplied =
    filters.status !== EMPTY_FILTERS.status ||
    filters.type !== EMPTY_FILTERS.type ||
    filters.projectId !== undefined ||
    filters.query !== EMPTY_FILTERS.query;

  return (
    <PageShell data-testid="page-automations">
      <PageHeader
        title={intl.formatMessage(automationsPageViewMessages.pageTitle)}
        actions={renderActionLink({
          href: createHref,
          kind: "header",
          children: (
            <>
              <PlusIcon />
              <FormattedMessage {...automationsPageViewMessages.newAutomation} />
            </>
          ),
        })}
      >
        {isEmpty ? null : (
          <Row spacing="1u" alignY="center" collapseBelow="small">
            <SearchField
              pageSearch
              width="large"
              value={filters.query}
              onValueChange={(query) => setFilters((current) => ({ ...current, query }))}
              label={intl.formatMessage(automationsPageViewMessages.searchPlaceholder)}
              placeholder={intl.formatMessage(automationsPageViewMessages.searchPlaceholder)}
            />
            {showProject ? (
              <ViewToolbarFilterMenu<AutomationFilterField>
                categories={categories}
                selectedValues={selectedValues}
                onToggleValue={onToggleValue}
                activeCount={activeFilters.length}
              />
            ) : null}
          </Row>
        )}
      </PageHeader>

      {projectId ? null : (
        <GithubAutoReviewRow
          organizationSlug={organizationSlug}
          settings={autoReview}
          isLoading={autoReviewLoading}
          error={autoReviewError}
          isSaving={autoReviewSaving}
          onSave={onSaveAutoReview}
        />
      )}

      {isEmpty ? (
        <AutomationsEmptyState
          assistantPrompt={
            assistant ? (
              <AutomationAssistantPrompt
                aiFeaturesStatus={assistant.aiFeaturesStatus}
                onSubmitPrompt={assistant.onSubmitPrompt}
                organizationSlug={organizationSlug}
                pending={assistant.pending}
              />
            ) : null
          }
          browseLink={renderActionLink({
            href: createHref,
            kind: "secondary",
            children: <FormattedMessage {...automationsPageViewMessages.browseWaysToStart} />,
          })}
        />
      ) : (
        <Rows tagName="section" spacing="1.5u">
          {renderSavedViews?.({ filters, onOpen: setFilters })}
          {isLoading || error ? null : (
            <div className="-m-1 overflow-x-auto p-1">
              <ToggleGroup<AutomationListFilters["status"]>
                value={[filters.status]}
                size="sm"
                aria-label={intl.formatMessage(automationsPageViewMessages.filterStatusLabel)}
                onValueChange={([status]) => {
                  if (status) {
                    setFilters((current) => ({ ...current, status }));
                  }
                }}
              >
                {statusFilters.map((status) => (
                  <ToggleGroupItem<AutomationListFilters["status"]> key={status} value={status}>
                    <FormattedMessage
                      {...automationsPageViewMessages.filterCount}
                      values={{
                        label: intl.formatMessage(STATUS_FILTER_MESSAGES[status]),
                        count: <span className="tabular-nums opacity-80">{counts[status]}</span>,
                      }}
                    />
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          )}
          <ViewToolbarActiveFilters<AutomationFilterField>
            filters={activeFilters}
            categories={categories}
            selectedValues={selectedValues}
            onToggleValue={onToggleValue}
            onRemove={(field) => setFilter(field, null)}
            onClearAll={() =>
              setFilters((current) => ({ ...current, type: "all", projectId: undefined }))
            }
            variant="page"
          />
          <Box borderRadius="panel" border="standard">
            <div
              className={`${listGridClass} hidden border-b border-border px-4 py-3 text-xs font-medium text-muted-foreground sm:grid`}
            >
              <Text tagName="span" size="inherit">
                <FormattedMessage {...automationsPageViewMessages.columnAutomation} />
              </Text>
              {showProject ? (
                <Text tagName="span" size="inherit">
                  <FormattedMessage {...automationsPageViewMessages.columnProject} />
                </Text>
              ) : null}
              <Text tagName="span" size="inherit">
                <FormattedMessage {...automationsPageViewMessages.columnType} />
              </Text>
              <Text tagName="span" size="inherit">
                <FormattedMessage {...automationsPageViewMessages.columnStatus} />
              </Text>
              <Text tagName="span" size="inherit">
                <FormattedMessage {...automationsPageViewMessages.columnLastRun} />
              </Text>
            </div>
            {isLoading ? (
              <AutomationListSkeleton showProject={showProject} />
            ) : error ? (
              <Box display="flex" flexDirection="column" spacing="0.5u" paddingX="2u" paddingY="5u">
                <TypographyP tone="critical" size="small" weight="medium">
                  <FormattedMessage {...automationsPageViewMessages.loadError} />
                </TypographyP>
                <TypographyP size="xsmall" tone="subtle">
                  {error instanceof Error
                    ? error.message
                    : intl.formatMessage(automationsPageViewMessages.loadErrorFallback)}
                </TypographyP>
              </Box>
            ) : visibleItems.length === 0 ? (
              <Box
                display="flex"
                flexDirection="column"
                alignY="start"
                spacing="1.5u"
                paddingX="2u"
                paddingY="5u"
              >
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...automationsPageViewMessages.noMatches} />
                </TypographyP>
                {filtersApplied ? (
                  <Button variant="outline" size="sm" onClick={() => setFilters(EMPTY_FILTERS)}>
                    <FormattedMessage {...automationsPageViewMessages.clearFilters} />
                  </Button>
                ) : null}
              </Box>
            ) : (
              visibleItems.map((item) => (
                <Fragment key={`${item.type}:${item.id}`}>
                  {renderAutomationLink({
                    href: resolveAutomationItemHref(item, organizationSlug, automationsBasePath),
                    className: cn(
                      listGridClass,
                      "border-b border-border px-4 py-4 transition-colors last:border-b-0 hover:bg-accent-muted",
                    ),
                    children: (
                      <>
                        <Row spacing="1.5u" alignY="center" width="auto" minWidth="0">
                          <AutomationRowTriggerIcon item={item} />
                          <Box minWidth="0">
                            <Text lineClamp={1} size="small" weight="medium">
                              {item.name}
                            </Text>
                            <Text lineClamp={1} size="xsmall" tone="subtle">
                              {item.type === "agent"
                                ? resolveAgentAutomationSummary(intl, item.automation)
                                : resolveVisualWorkflowSummary(intl, item.workflow)}
                            </Text>
                          </Box>
                        </Row>
                        {showProject ? (
                          <Box tagName="span" minWidth="0" hideBelow="small" display="block">
                            <AutomationProjectCell item={item} projectNames={projectNames} />
                          </Box>
                        ) : null}
                        <Box tagName="span" hideBelow="small" display="block">
                          <AutomationTypeLabel type={item.type} />
                        </Box>
                        <Text tagName="span" size="inherit">
                          <AutomationStatusBadge status={item.status} />
                        </Text>
                        <Box
                          tagName="span"
                          textSize="small"
                          textTone="subtle"
                          hideBelow="small"
                          display="block"
                        >
                          <AutomationLastRun item={item} now={now} />
                        </Box>
                      </>
                    ),
                  })}
                </Fragment>
              ))
            )}
          </Box>
        </Rows>
      )}
    </PageShell>
  );
}
