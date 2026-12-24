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
import type { QueryClient } from "@tanstack/react-query";

import { createAutomationsApi } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automations-api";
import { apiClient } from "@/lib/api-client-instance";
import { hasWorkspaceAutomationZendeskTool } from "@/lib/agents/workspace-automation-types";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isZendeskSourcePath, type ZendeskPushItem } from "@/lib/zendesk/zendesk-push-item";

export type ContentEditorZendeskPushCandidate = {
  automationId: string;
  name: string;
  eligibleLocaleCount: number;
  pushRunInProgress: boolean;
};

export function contentEditorZendeskPushQueryKey(
  organizationSlug: string,
  projectId: string,
  sourcePath?: string | null,
) {
  return sourcePath
    ? (["content-editor-zendesk-push", organizationSlug, projectId, sourcePath] as const)
    : (["content-editor-zendesk-push", organizationSlug, projectId] as const);
}

export function invalidateContentEditorZendeskPushQueries(
  queryClient: QueryClient,
  organizationSlug: string,
  projectId: string,
) {
  void queryClient.invalidateQueries({
    queryKey: contentEditorZendeskPushQueryKey(organizationSlug, projectId),
  });
}

const automationsApi = createAutomationsApi(apiClient);
const STORYBLOK_PUSH_DETAIL_CONCURRENCY = 3;

export async function fetchContentEditorZendeskPushCandidates(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath?: string | null;
}): Promise<ContentEditorZendeskPushCandidate[]> {
  if (!input.sourcePath || !isZendeskSourcePath(input.sourcePath)) {
    return [];
  }
  let automations;
  try {
    automations = await automationsApi.listAutomations(input.organizationSlug, {
      projectId: input.projectId,
    });
  } catch {
    return [];
  }

  const zendeskAutomations = automations.filter(
    (automation) =>
      automation.status === "active" && hasWorkspaceAutomationZendeskTool(automation.toolConfig),
  );

  if (zendeskAutomations.length === 0) {
    return [];
  }

  const details = await mapWithConcurrency(
    zendeskAutomations,
    STORYBLOK_PUSH_DETAIL_CONCURRENCY,
    async (automation) => {
      const response = await apiClient.api.orgs[":organizationSlug"].automations[
        ":automationId"
      ].$get({
        param: {
          organizationSlug: input.organizationSlug,
          automationId: automation.id,
        },
        query: {},
      });
      if (!response.ok) {
        return null;
      }
      const body = await response.json();
      const zendeskPush = body.zendeskPush as
        | { eligibleLocaleCount?: number; pushRunInProgress?: boolean }
        | null
        | undefined;
      return {
        automationId: automation.id,
        name: automation.name,
        eligibleLocaleCount: zendeskPush?.eligibleLocaleCount ?? 0,
        pushRunInProgress: zendeskPush?.pushRunInProgress ?? false,
      } satisfies ContentEditorZendeskPushCandidate;
    },
  );

  return details.filter((entry): entry is ContentEditorZendeskPushCandidate => entry != null);
}

export type ContentEditorZendeskIngestCandidate = {
  automationId: string;
  name: string;
  runInProgress: boolean;
};

export function contentEditorZendeskIngestQueryKey(
  organizationSlug: string,
  projectId: string,
  sourcePath?: string | null,
) {
  return sourcePath
    ? (["content-editor-zendesk-ingest", organizationSlug, projectId, sourcePath] as const)
    : (["content-editor-zendesk-ingest", organizationSlug, projectId] as const);
}

export async function fetchContentEditorZendeskIngestCandidates(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath?: string | null;
}): Promise<ContentEditorZendeskIngestCandidate[]> {
  if (!input.sourcePath || !isZendeskSourcePath(input.sourcePath)) {
    return [];
  }
  let automations;
  try {
    automations = await automationsApi.listAutomations(input.organizationSlug, {
      projectId: input.projectId,
    });
  } catch {
    return [];
  }

  const zendeskAutomations = automations.filter(
    (automation) =>
      automation.status === "active" && hasWorkspaceAutomationZendeskTool(automation.toolConfig),
  );
  if (zendeskAutomations.length === 0) {
    return [];
  }

  const details = await mapWithConcurrency(
    zendeskAutomations,
    STORYBLOK_PUSH_DETAIL_CONCURRENCY,
    async (automation) => {
      const response = await apiClient.api.orgs[":organizationSlug"].automations[
        ":automationId"
      ].$get({
        param: {
          organizationSlug: input.organizationSlug,
          automationId: automation.id,
        },
        query: {},
      });
      if (!response.ok) {
        return null;
      }
      const body = await response.json();
      return {
        automationId: automation.id,
        name: automation.name,
        runInProgress: (body.recentRuns ?? []).some(
          (run: { status?: string }) => run.status === "queued" || run.status === "running",
        ),
      } satisfies ContentEditorZendeskIngestCandidate;
    },
  );

  return details.filter((entry): entry is ContentEditorZendeskIngestCandidate => entry != null);
}

export function contentEditorZendeskPushItemsQueryKey(
  organizationSlug: string,
  automationId: string,
) {
  return ["content-editor-zendesk-push-items", organizationSlug, automationId] as const;
}

export function zendeskItemTitleFromSourcePath(sourcePath: string): string {
  const filename = sourcePath.split("/").pop() ?? sourcePath;
  return filename.replace(/\.(?:html|json)$/i, "") || sourcePath;
}

export function defaultSelectedZendeskPushSourcePaths(
  items: readonly ZendeskPushItem[],
  sourcePath: string | null | undefined,
) {
  if (!sourcePath || !items.some((item) => item.sourcePath === sourcePath)) {
    return [];
  }
  return [sourcePath];
}

export async function fetchContentEditorZendeskPushItems(input: {
  organizationSlug: string;
  automationId: string;
}): Promise<ZendeskPushItem[]> {
  const response = await apiClient.api.orgs[":organizationSlug"].automations[":automationId"].$get({
    param: {
      organizationSlug: input.organizationSlug,
      automationId: input.automationId,
    },
    query: {
      includePushArticles: "true",
    },
  });
  if (!response.ok) {
    throw new Error("Failed to load Zendesk push items");
  }
  const body = await response.json();
  const items = (body.zendeskPush as { items?: ZendeskPushItem[] } | null)?.items ?? [];
  return items.filter((item) => isZendeskSourcePath(item.sourcePath));
}
