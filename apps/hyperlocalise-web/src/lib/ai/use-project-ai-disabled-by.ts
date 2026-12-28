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
import { useQuery } from "@tanstack/react-query";

import type { ProjectContentEditorBehavior } from "@/lib/go-svc/go-svc-client.types";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { isEncodedProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import type { AiDisabledBy } from "./ai-policy";

/** Shared by everything that reads a project's editor settings, so a page loads them once. */
export function projectContentEditorBehaviorQueryKey(organizationSlug: string, projectId: string) {
  return ["project-content-editor-behavior", organizationSlug, projectId];
}

/**
 * The widest switch that has AI off for a project, or null while it loads, when AI is on and when
 * the setting can't be read. It only decides what is offered: the server refuses AI by itself.
 */
export function useProjectAiDisabledBy({
  organizationSlug,
  projectId,
  enabled = true,
}: {
  organizationSlug: string;
  projectId: string;
  enabled?: boolean;
}): AiDisabledBy | null {
  const { client } = useGoSvcClient();
  const query = useQuery({
    queryKey: projectContentEditorBehaviorQueryKey(organizationSlug, projectId),
    queryFn: async (): Promise<ProjectContentEditorBehavior> =>
      (await client.project.contentEditorBehavior(organizationSlug, projectId))
        .contentEditorBehavior,
    // A project of a connected TMS has no switch of its own.
    enabled: enabled && !isEncodedProviderProjectId(projectId),
    staleTime: 30_000,
  });
  return query.data?.aiDisabledBy ?? null;
}
