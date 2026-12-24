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
import { hasWorkspaceAutomationNotionTool } from "@/lib/agents/workspace-automation-types";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isNotionSourcePath } from "@/lib/notion/constants";
import type { NotionPushItem } from "@/lib/notion/notion-push-item";

export type ContentEditorNotionPushCandidate = {
  automationId: string;
  name: string;
  eligibleLocaleCount: number;
  pushRunInProgress: boolean;
  /** The push also replaces translated pages that someone changed in Notion. */
  overwritesChanges: boolean;
};

export function contentEditorNotionPushQueryKey(
  organizationSlug: string,
  projectId: string,
  sourcePath?: string | null,
) {
  return sourcePath
    ? (["content-editor-notion-push", organizationSlug, projectId, sourcePath] as const)
    : (["content-editor-notion-push", organizationSlug, projectId] as const);
}

export function invalidateContentEditorNotionPushQueries(
  queryClient: QueryClient,
  organizationSlug: string,
  projectId: string,
) {
  void queryClient.invalidateQueries({
    queryKey: contentEditorNotionPushQueryKey(organizationSlug, projectId),
  });
}

const automationsApi = createAutomationsApi(apiClient);
const NOTION_PUSH_DETAIL_CONCURRENCY = 3;

export async function fetchContentEditorNotionPushCandidates(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath?: string | null;
}): Promise<ContentEditorNotionPushCandidate[]> {
  if (!input.sourcePath || !isNotionSourcePath(input.sourcePath)) {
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

  const notionAutomations = automations.filter(
    (automation) =>
      automation.status === "active" && hasWorkspaceAutomationNotionTool(automation.toolConfig),
  );

  if (notionAutomations.length === 0) {
    return [];
  }

  const details = await mapWithConcurrency(
    notionAutomations,
    NOTION_PUSH_DETAIL_CONCURRENCY,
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
      const notionPush = body.notionPush as
        | { eligibleLocaleCount?: number; pushRunInProgress?: boolean }
        | null
        | undefined;
      return {
        automationId: automation.id,
        name: automation.name,
        eligibleLocaleCount: notionPush?.eligibleLocaleCount ?? 0,
        pushRunInProgress: notionPush?.pushRunInProgress ?? false,
        overwritesChanges: Boolean(automation.toolConfig.notion?.overwriteRemoteChanges),
      } satisfies ContentEditorNotionPushCandidate;
    },
  );

  return details.filter((entry): entry is ContentEditorNotionPushCandidate => entry != null);
}

export type ContentEditorNotionIngestCandidate = {
  automationId: string;
  name: string;
  runInProgress: boolean;
};

export function contentEditorNotionIngestQueryKey(
  organizationSlug: string,
  projectId: string,
  sourcePath?: string | null,
) {
  return sourcePath
    ? (["content-editor-notion-ingest", organizationSlug, projectId, sourcePath] as const)
    : (["content-editor-notion-ingest", organizationSlug, projectId] as const);
}

export async function fetchContentEditorNotionIngestCandidates(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath?: string | null;
}): Promise<ContentEditorNotionIngestCandidate[]> {
  if (!input.sourcePath || !isNotionSourcePath(input.sourcePath)) {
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

  const notionAutomations = automations.filter(
    (automation) =>
      automation.status === "active" && hasWorkspaceAutomationNotionTool(automation.toolConfig),
  );
  if (notionAutomations.length === 0) {
    return [];
  }

  const details = await mapWithConcurrency(
    notionAutomations,
    NOTION_PUSH_DETAIL_CONCURRENCY,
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
      } satisfies ContentEditorNotionIngestCandidate;
    },
  );

  return details.filter((entry): entry is ContentEditorNotionIngestCandidate => entry != null);
}

export function contentEditorNotionPushItemsQueryKey(
  organizationSlug: string,
  automationId: string,
) {
  return ["content-editor-notion-push-items", organizationSlug, automationId] as const;
}

export function notionItemTitleFromSourcePath(sourcePath: string): string {
  const filename = sourcePath.split("/").pop() ?? sourcePath;
  // A page without a title has only its id for a name.
  return filename.replace(/-?[0-9a-f]{32}\.html$/, "") || filename;
}

export async function fetchContentEditorNotionPushItems(input: {
  organizationSlug: string;
  automationId: string;
}): Promise<NotionPushItem[]> {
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
    throw new Error("Couldn't load Notion push items");
  }
  const body = await response.json();
  const items = (body.notionPush as { items?: NotionPushItem[] } | null)?.items ?? [];
  return items.filter((item) => isNotionSourcePath(item.sourcePath));
}
