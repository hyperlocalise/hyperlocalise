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
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useIntl, type IntlShape } from "react-intl";

import type { OrganizationCapability } from "@/api/auth/policy";
import { buildIssueDetailHref } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-detail-utils";
import { getIssueStatusFilterMessage } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-list-filters-bar.messages";
import {
  ISSUE_STATUS_FILTERS,
  type IssueStatusFilter,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-list-url-state";
import { createAutomationsApi } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-api";
import { createVisualWorkflowsApi } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/visual-workflows-api";
import { getJobName } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/job-row";
import { buildJobDetailHref } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-view-helpers";
import type { JobListResponse } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/workspace-jobs-query";
import { useCommandMenuSection } from "@/components/ui/command-menu/command-menu-context";
import { matchCommands } from "@/components/ui/command-menu/command-menu-search";
import type {
  CommandMenuCommand,
  CommandMenuSection,
} from "@/components/ui/command-menu/command-menu-store";
import { apiClient } from "@/lib/api-client-instance";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { appShellCommandMenuMessages as messages } from "./app-shell-command-menu.messages";
import {
  buildAutomationsPath,
  buildOrganizationPath,
  findNavigationPage,
  type NavigationGroup,
  type NavigationItem,
} from "./navigation-config";

/** Few enough that one kind of content does not push the others out of sight. */
const MAX_RESULTS = 8;
/** Typing on filters the loaded list, so only the first letters wait for the network. */
const LIST_STALE_MS = 60_000;

type ContentContext = {
  organizationSlug: string;
  client: GoSvcClient;
  intl: IntlShape;
  visualWorkflowsEnabled: boolean;
};

type ContentSource = {
  /** The workspace page that lists this content. Without it, the source is left out. */
  page: string;
  /** What the endpoint asks for, when that is more than opening the page. */
  capability?: OrganizationCapability;
  /** The page's own name, unless the menu needs another. */
  label?: (intl: IntlShape) => string;
} & (
  | {
      /** The server finds the matches. */
      find: (
        context: ContentContext,
        query: string,
        signal: AbortSignal,
      ) => Promise<CommandMenuCommand[]>;
    }
  | {
      /** For a list the server returns whole and cannot search: loads it and matches here. */
      load: (context: ContentContext) => Promise<CommandMenuCommand[]>;
    }
);

const SOURCES: readonly ContentSource[] = [
  {
    page: "issues",
    find: async ({ client, intl, organizationSlug }, query, signal) => {
      const { issues } = await client.issueSheet.searchOrg(
        organizationSlug,
        { q: query.slice(0, 100), limit: MAX_RESULTS },
        { signal },
      );
      return issues.map((issue) => ({
        id: `issue:${issue.issueId}`,
        label: issue.title,
        detail: isIssueStatus(issue.status)
          ? intl.formatMessage(getIssueStatusFilterMessage(issue.status))
          : undefined,
        href: buildIssueDetailHref({
          organizationSlug,
          issueId: issue.issueId,
          scope: "organization",
        }),
      }));
    },
  },
  {
    page: "my-work",
    label: (intl) => intl.formatMessage(messages.jobs),
    find: async ({ client, intl, organizationSlug }, query, signal) => {
      const { jobs } = await client.job.list<JobListResponse>(
        organizationSlug,
        { search: query, limit: MAX_RESULTS },
        { signal },
      );
      return jobs.flatMap((job) => {
        const href = buildJobDetailHref(organizationSlug, job.projectId, job.id);
        return href
          ? {
              id: `job:${job.id}`,
              label: getJobName(job, intl),
              detail: job.projectName ?? undefined,
              href,
            }
          : [];
      });
    },
  },
  {
    page: "glossaries",
    find: async ({ client, organizationSlug }, query, signal) => {
      const { glossaries } = await client.glossary.list(
        organizationSlug,
        { search: query, limit: MAX_RESULTS },
        { signal },
      );
      return glossaries.map(({ id, name }) => ({
        id: `glossary:${id}`,
        label: name,
        href: buildOrganizationPath(organizationSlug, `glossaries/${encodeURIComponent(id)}`),
      }));
    },
  },
  {
    page: "translation-memories",
    find: async ({ client, organizationSlug }, query, signal) => {
      const { memories } = await client.memory.list(
        organizationSlug,
        { search: query, limit: MAX_RESULTS },
        { signal },
      );
      return memories.map(({ id, name }) => ({
        id: `translation-memory:${id}`,
        label: name,
        href: buildOrganizationPath(
          organizationSlug,
          `translation-memories/${encodeURIComponent(id)}`,
        ),
      }));
    },
  },
  {
    page: "dictionaries",
    find: async ({ client, organizationSlug }, query, signal) => {
      const { dictionaries } = await client.dictionary.list(
        organizationSlug,
        { search: query, limit: MAX_RESULTS },
        { signal },
      );
      return dictionaries.map(({ id, name }) => ({
        id: `dictionary:${id}`,
        label: name,
        href: buildOrganizationPath(organizationSlug, `dictionaries/${encodeURIComponent(id)}`),
      }));
    },
  },
  {
    page: "automations",
    capability: "integrations:write",
    load: async ({ visualWorkflowsEnabled, organizationSlug }) => {
      const [automations, workflows] = await Promise.all([
        createAutomationsApi(apiClient).listAutomations(organizationSlug),
        visualWorkflowsEnabled
          ? createVisualWorkflowsApi().listVisualWorkflows(organizationSlug)
          : [],
      ]);
      return [
        ...automations.map(({ id, name }) => ({
          id: `automation:${id}`,
          label: name,
          href: buildAutomationsPath(organizationSlug, { automationId: id }),
        })),
        ...workflows.map(({ id, name }) => ({
          id: `visual-workflow:${id}`,
          label: name,
          href: `${buildAutomationsPath(organizationSlug)}/visual-workflows/${id}`,
        })),
      ];
    },
  },
];

function isIssueStatus(status: string): status is IssueStatusFilter {
  return ISSUE_STATUS_FILTERS.some((known) => known === status);
}

/** Finds the workspace's content by name, for every kind that this person has a page for. */
export function CommandMenuContent({
  organizationSlug,
  navigationGroups,
  capabilities,
  visualWorkflowsEnabled,
}: {
  organizationSlug: string;
  navigationGroups: readonly NavigationGroup[];
  capabilities: readonly OrganizationCapability[];
  visualWorkflowsEnabled: boolean;
}) {
  return SOURCES.map((source) => {
    const item = findNavigationPage(navigationGroups, organizationSlug, source.page);
    const isAllowed = !source.capability || capabilities.includes(source.capability);
    return item && isAllowed ? (
      <ContentSection
        key={source.page}
        source={source}
        item={item}
        organizationSlug={organizationSlug}
        visualWorkflowsEnabled={visualWorkflowsEnabled}
      />
    ) : null;
  });
}

function ContentSection({
  source,
  item,
  organizationSlug,
  visualWorkflowsEnabled,
}: {
  source: ContentSource;
  item: NavigationItem;
  organizationSlug: string;
  visualWorkflowsEnabled: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const label = source.label?.(intl) ?? item.label;

  const section = useMemo<CommandMenuSection>(() => {
    const context = { organizationSlug, client, intl, visualWorkflowsEnabled };
    return {
      id: `content.${source.page}`,
      label,
      search: async (query, { signal }) => {
        const found =
          "find" in source
            ? await source.find(context, query, signal)
            : matchCommands(
                await queryClient.fetchQuery({
                  queryKey: ["command-menu", organizationSlug, source.page, intl.locale],
                  queryFn: () => source.load(context),
                  staleTime: LIST_STALE_MS,
                }),
                label,
                query,
              );
        return found.slice(0, MAX_RESULTS).map((command) => ({ icon: item.icon, ...command }));
      },
    };
  }, [
    visualWorkflowsEnabled,
    client,
    intl,
    item.icon,
    label,
    organizationSlug,
    queryClient,
    source,
  ]);
  useCommandMenuSection(section);
  return null;
}
