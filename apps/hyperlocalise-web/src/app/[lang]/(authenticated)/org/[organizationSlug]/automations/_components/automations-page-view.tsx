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
import { useKeptFilters } from "@/components/app-shell/store/use-kept-filters";
import { PlusIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { buildAutomationsPath } from "@/components/app-shell/navigation-config";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { PlanLimitedAction, type PlanLimitProps } from "@/components/ui/plan-limit";
import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";
import type { AiFeaturesAccessStatus } from "@/lib/billing/use-ai-features-access";
import type { VisualWorkflowRecord } from "@/lib/visual-workflows/visual-workflow-types";
import { AutomationList } from "@/packages/automations/tracking-automations/automation-list";
import { AutomationToolbar } from "@/packages/automations/tracking-automations/automation-toolbar";
import type { SavedViews } from "@/packages/workspace/saving-views/saved-views-store";
import { AutomationsEmptyState } from "@/packages/automations/tracking-automations/automations-empty-state";
import {
  GithubAutoReviewRow,
  type GithubAutoReviewChange,
  type GithubAutoReviewSettings,
} from "@/packages/automations/tracking-automations/github-auto-review-row";
import {
  filterAutomations,
  NO_AUTOMATION_FILTERS,
  type AutomationFilters,
  type AutomationLinkRenderer,
  type ProjectNames,
} from "@/packages/automations/tracking-automations/tracked-automation";

import { AutomationAssistantPrompt } from "./automation-assistant-prompt";
import { automationsPageViewMessages } from "./automations-page-view.messages";
import { useTrackedAutomations } from "./use-tracked-automations";

export function defaultRenderAutomationLink({
  href,
  children,
  className,
}: Parameters<AutomationLinkRenderer>[0]) {
  return (
    <OrgNavLink href={href} className={className}>
      {children}
    </OrgNavLink>
  );
}

export type AutomationsActionLinkRenderer = (props: {
  href: string;
  children: ReactNode;
  kind?: "header" | "secondary";
}) => ReactNode;

export const AUTOMATIONS_ACTION_LINK_BUTTON_PROPS = {
  header: { size: "sm" },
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
  automationLimit,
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
  onSaveAutoReview,
  onAutoReviewDirtyChange,
  renderSavedViews,
  renderAutomationLink = defaultRenderAutomationLink,
  renderActionLink = defaultRenderActionLink,
}: {
  organizationSlug: string;
  projectId?: string;
  automations: WorkspaceAutomationRecord[];
  /** The automations that are left on the plan. Null while it is not known. */
  automationLimit?: PlanLimitProps | null;
  visualWorkflows?: VisualWorkflowRecord[];
  /** Whether this person can see workflows, so the list offers to filter by type. */
  workflowsAvailable?: boolean;
  /** Project names by id for the workspace list's Project column; undefined while loading. */
  projectNames?: ProjectNames;
  initialTypeFilter?: AutomationFilters["type"];
  assistant?: AutomationsPageAssistant;
  isLoading: boolean;
  error?: unknown;
  now?: number;
  autoReview?: GithubAutoReviewSettings | null;
  autoReviewLoading?: boolean;
  autoReviewError?: unknown;
  onSaveAutoReview: (input: GithubAutoReviewChange) => Promise<void>;
  /** Whether an Auto-review prompt is typed and not saved. */
  onAutoReviewDirtyChange?: (isDirty: boolean) => void;
  /** Gives the toolbar the person's saved views. */
  renderSavedViews?: (list: {
    filters: AutomationFilters;
    onOpen: (filters: AutomationFilters) => void;
    children: (savedViews: SavedViews) => ReactNode;
  }) => ReactNode;
  renderAutomationLink?: AutomationLinkRenderer;
  renderActionLink?: AutomationsActionLinkRenderer;
}) {
  const intl = useIntl();
  const [filters, setFilters] = useState<AutomationFilters>({
    ...NO_AUTOMATION_FILTERS,
    type: initialTypeFilter,
  });
  useKeptFilters("automations", filters, setFilters);
  const automationsBasePath = buildAutomationsPath(organizationSlug, { projectId });
  const createHref = `${automationsBasePath}/create`;

  const trackedAutomations = useTrackedAutomations({
    organizationSlug,
    projectId,
    automations,
    visualWorkflows,
  });
  const visibleAutomations = useMemo(
    () => filterAutomations(trackedAutomations, filters, projectNames),
    [filters, projectNames, trackedAutomations],
  );
  const showProject = !projectId;
  const isEmpty = !isLoading && !error && trackedAutomations.length === 0;
  const pageTitle = intl.formatMessage(automationsPageViewMessages.pageTitle);
  const toolbar = (savedViews?: SavedViews) => (
    <AutomationToolbar
      title={pageTitle}
      savedViews={savedViews}
      automations={trackedAutomations}
      filters={filters}
      onFiltersChange={setFilters}
      projectNames={projectNames}
      offersProject={showProject}
      offersType={workflowsAvailable}
      isLoading={isLoading || Boolean(error)}
      actions={
        <PlanLimitedAction planLimit={automationLimit}>
          {renderActionLink({
            href: createHref,
            kind: "header",
            children: (
              <>
                <PlusIcon />
                <FormattedMessage {...automationsPageViewMessages.newAutomation} />
              </>
            ),
          })}
        </PlanLimitedAction>
      }
    />
  );

  return (
    <PageShell data-testid="page-automations">
      {isEmpty ? (
        <PageHeader title={pageTitle} />
      ) : renderSavedViews ? (
        renderSavedViews({ filters, onOpen: setFilters, children: toolbar })
      ) : (
        toolbar()
      )}

      {projectId ? null : (
        <GithubAutoReviewRow
          renderIntegrationsLink={(label) => (
            <Link
              href={`/org/${organizationSlug}/integrations`}
              className="text-foreground underline underline-offset-4"
            >
              {label}
            </Link>
          )}
          settings={autoReview}
          isLoading={autoReviewLoading}
          error={autoReviewError}
          onSave={onSaveAutoReview}
          onDirtyChange={onAutoReviewDirtyChange}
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
          <AutomationList
            automations={visibleAutomations}
            projectNames={projectNames}
            showProject={showProject}
            isLoading={isLoading}
            error={error}
            nothingFound={{
              query: filters.query,
              isFiltered:
                filters.status !== "all" ||
                filters.type !== "all" ||
                filters.projectId !== undefined,
              onClearSearch: () => setFilters({ ...filters, query: "" }),
              onClearFilters: () => setFilters({ ...NO_AUTOMATION_FILTERS, query: filters.query }),
            }}
            renderLink={renderAutomationLink}
            now={now}
          />
        </Rows>
      )}
    </PageShell>
  );
}
