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
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  VisualNodeConfig,
  VisualWorkflowRfNode,
  VisualWorkScope,
} from "@/lib/visual-workflows/schema/types";

import {
  countableScope,
  uncountableReason,
  workStepProjectId,
  workStepScope,
} from "@/packages/workflows/choosing-work/work-scope";

/** What a scope covers in a project right now, as the count route gives it. */
export type WorkPreview = {
  counts: { files: number; languages: number; strings: number; words: number };
  languages: string[];
  files: { path: string; name: string }[];
};

export type LanguageGroup = { id: string; name: string; locales: string[] };

/** A project file a step can be told to work on, by the id steps know it by. */
export type WorkFileOption = { sourceFileId: string; path: string };

/**
 * The project's files the picker read. `complete` is false when the project may have more files
 * than one read returns, so a picked id missing from `files` may still be a real file.
 */
export type WorkFileList = { files: WorkFileOption[]; complete: boolean };

/** Where the What line reads counts, language groups and files; tests pass their own. */
export type WorkWhatSources = {
  preview: (
    input: { organizationSlug: string; projectId: string; scope: VisualWorkScope },
    signal?: AbortSignal,
  ) => Promise<WorkPreview>;
  listGroups: (organizationSlug: string, signal?: AbortSignal) => Promise<LanguageGroup[]>;
  createGroup: (
    organizationSlug: string,
    body: { name: string; locales: string[] },
  ) => Promise<LanguageGroup>;
  updateGroup: (
    organizationSlug: string,
    groupId: string,
    body: { name?: string; locales?: string[] },
  ) => Promise<LanguageGroup>;
  deleteGroup: (organizationSlug: string, groupId: string) => Promise<void>;
  listFiles: (
    organizationSlug: string,
    projectId: string,
    signal?: AbortSignal,
  ) => Promise<WorkFileList>;
};

/** The picker reads at most this many of a project's files. */
export const WORK_FILE_LIMIT = 1_000;
/** How long the count waits after the last change before it asks again. */
export const WORK_PREVIEW_DEBOUNCE_MS = 400;

const org = apiClient.api.orgs[":organizationSlug"];

/** The workspace's language groups from the group route; step cards and the What line share it. */
export async function listLanguageGroups(
  organizationSlug: string,
  signal?: AbortSignal,
): Promise<LanguageGroup[]> {
  const response = await org["language-groups"].$get(
    { param: { organizationSlug } },
    { init: { signal } },
  );
  if (!response.ok) throw await readApiResponseError(response, "Couldn't load language groups");
  return (await response.json()).languageGroups;
}

const hostedSources: Omit<WorkWhatSources, "listFiles"> = {
  preview: async ({ organizationSlug, projectId, scope }, signal) => {
    const response = await org["visual-workflow-scope"].preview.$post(
      { param: { organizationSlug }, json: { projectId, scope } },
      { init: { signal } },
    );
    if (!response.ok) throw await readApiResponseError(response, "Couldn't count the work");
    return (await response.json()).preview;
  },
  listGroups: listLanguageGroups,
  createGroup: async (organizationSlug, body) => {
    const response = await org["language-groups"].$post({
      param: { organizationSlug },
      json: body,
    });
    if (!response.ok) throw await readApiResponseError(response, "Couldn't create the group");
    return (await response.json()).languageGroup;
  },
  updateGroup: async (organizationSlug, groupId, body) => {
    const response = await org["language-groups"][":groupId"].$patch({
      param: { organizationSlug, groupId },
      json: body,
    });
    if (!response.ok) throw await readApiResponseError(response, "Couldn't save the group");
    return (await response.json()).languageGroup;
  },
  deleteGroup: async (organizationSlug, groupId) => {
    const response = await org["language-groups"][":groupId"].$delete({
      param: { organizationSlug, groupId },
    });
    if (!response.ok) throw await readApiResponseError(response, "Couldn't delete the group");
  },
};

/** The app's own sources: the count and group routes, and the project's files from go-svc. */
export function useWorkWhatSources(override?: WorkWhatSources): WorkWhatSources {
  const { client } = useGoSvcClient();
  return useMemo(
    () =>
      override ?? {
        ...hostedSources,
        listFiles: async (organizationSlug, projectId, signal) => {
          const body = await client.project.files(
            organizationSlug,
            projectId,
            { limit: WORK_FILE_LIMIT },
            { signal },
          );
          const seen = new Set<string>();
          const files = body.files.flatMap((file) => {
            if (!file.storedFileId || seen.has(file.storedFileId)) return [];
            seen.add(file.storedFileId);
            return [{ sourceFileId: file.storedFileId, path: file.sourcePath }];
          });
          // The route gives no total, so a full page may have more files behind it.
          return { files, complete: body.files.length < WORK_FILE_LIMIT };
        },
      },
    [override, client],
  );
}

export function languageGroupsQueryKey(organizationSlug: string | undefined) {
  return ["language-groups", organizationSlug] as const;
}

/** How long a read of the workspace's language groups stays fresh. */
export const LANGUAGE_GROUPS_STALE_MS = 60_000;

/** The workspace's language groups, shared by every step's card and settings. */
export function useLanguageGroups(organizationSlug: string | undefined, sources: WorkWhatSources) {
  return useQuery({
    queryKey: languageGroupsQueryKey(organizationSlug),
    queryFn: ({ signal }) => sources.listGroups(organizationSlug!, signal),
    enabled: Boolean(organizationSlug),
    staleTime: LANGUAGE_GROUPS_STALE_MS,
  });
}

/** The project's files a step can be pointed at. */
export function useWorkFileOptions(
  organizationSlug: string | undefined,
  projectId: string | undefined,
  sources: WorkWhatSources,
  enabled = true,
) {
  return useQuery({
    queryKey: ["work-what-files", organizationSlug, projectId],
    queryFn: ({ signal }) => sources.listFiles(organizationSlug!, projectId!, signal),
    enabled: enabled && Boolean(organizationSlug && projectId),
    staleTime: 60_000,
  });
}

/** The project's target languages, read from the count route with no file chosen. */
export function useProjectLanguages(
  organizationSlug: string | undefined,
  projectId: string | undefined,
  sources: WorkWhatSources,
  enabled = true,
) {
  return useQuery({
    queryKey: ["work-what-project-languages", organizationSlug, projectId],
    queryFn: async ({ signal }) =>
      (
        await sources.preview(
          {
            organizationSlug: organizationSlug!,
            projectId: projectId!,
            scope: {
              files: { mode: "picked", sourceFileIds: [] },
              languages: { mode: "project" },
              strings: { state: "all" },
            },
          },
          signal,
        )
      ).languages,
    enabled: enabled && Boolean(organizationSlug && projectId),
    staleTime: 60_000,
  });
}

function useDebounced<T>(value: T, delayMs: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}

/** What stands between a step and its count, or a count that is loading, failed or known. */
export type WorkStepCount =
  | { status: "needs_project" | "at_run" | "unfinished" | "step_missing" | "loading" | "failed" }
  | { status: "ready"; preview: WorkPreview; stale: boolean };

/**
 * What a step's What covers in its project right now. It asks the count route a moment after the
 * last change, so typing a pattern does not ask once per key.
 */
export function useWorkStepCount({
  config,
  nodes,
  organizationSlug,
  sources,
}: {
  config: VisualNodeConfig;
  nodes: readonly Pick<VisualWorkflowRfNode, "id" | "data">[];
  organizationSlug: string | undefined;
  sources: WorkWhatSources;
}): WorkStepCount | null {
  const scope = workStepScope(config);
  const projectId = workStepProjectId(config, nodes);
  const countable = scope ? countableScope(scope, nodes) : null;
  const blocked = countable ? uncountableReason(countable) : null;
  const request = useMemo(
    () => (countable && !blocked && projectId ? JSON.stringify({ projectId, countable }) : null),
    // The scope is compared by what it says, not by which object holds it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(countable), blocked, projectId],
  );
  const settled = useDebounced(request, WORK_PREVIEW_DEBOUNCE_MS);
  const query = useQuery({
    queryKey: ["work-what-preview", organizationSlug, settled],
    queryFn: ({ signal }) => {
      const parsed = JSON.parse(settled!) as { projectId: string; countable: VisualWorkScope };
      return sources.preview(
        {
          organizationSlug: organizationSlug!,
          projectId: parsed.projectId,
          scope: parsed.countable,
        },
        signal,
      );
    },
    enabled: Boolean(organizationSlug && settled),
    staleTime: 30_000,
    retry: false,
    // Keep the last count on screen while the same project's count is asked again, not another's.
    placeholderData: (previous, previousQuery) => {
      const previousRequest = previousQuery?.queryKey[2];
      if (typeof previousRequest !== "string" || !settled) return undefined;
      const sameProject =
        (JSON.parse(previousRequest) as { projectId: string }).projectId ===
        (JSON.parse(settled) as { projectId: string }).projectId;
      return sameProject ? previous : undefined;
    },
  });

  if (!scope) return null;
  if (!countable) return { status: "step_missing" };
  if (blocked === "value") return { status: "at_run" };
  if (blocked === "empty") return { status: "unfinished" };
  if (!projectId || !organizationSlug) return { status: "needs_project" };
  if (query.data && !(query.isError && settled === request)) {
    return { status: "ready", preview: query.data, stale: settled !== request || query.isFetching };
  }
  if (query.isError && settled === request) return { status: "failed" };
  return { status: "loading" };
}
