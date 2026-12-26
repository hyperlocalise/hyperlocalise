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

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";

import { tmsLiveProjectsQueryKey } from "../../_hooks/use-tms-live-projects";
import { nativeProjectsQueryKey } from "./projects-page-queries";

/** Pins or unpins a project in the list that has it at once, and puts it back when that fails. */
export async function pinProject({
  queryClient,
  client,
  organizationSlug,
  project,
  isPinned,
}: {
  queryClient: QueryClient;
  client: { project: Pick<GoSvcClient["project"], "setPinned"> };
  organizationSlug: string;
  project: Pick<ProjectListRow, "id" | "source">;
  isPinned: boolean;
}) {
  const isNative = project.source === "native";
  const queryKey = isNative
    ? nativeProjectsQueryKey(organizationSlug)
    : tmsLiveProjectsQueryKey(organizationSlug);
  const show = (pinned: boolean) =>
    queryClient.setQueryData<{ id: string; isPinned?: boolean }[]>(queryKey, (projects) =>
      projects?.map((row) => (row.id === project.id ? { ...row, isPinned: pinned } : row)),
    );

  // A list that was asked for before this would bring the old pin back.
  await queryClient.cancelQueries({ queryKey, exact: true });
  show(isPinned);
  try {
    await withGoSvcErrorReason(client.project.setPinned(organizationSlug, project.id, isPinned));
  } catch (error) {
    show(!isPinned);
    throw error;
  }
  if (isNative) {
    // The breadcrumb and the command menu list pinned projects first too. A TMS's list is slow to
    // read, and nothing else in it changed.
    void queryClient.invalidateQueries({
      queryKey: ["translation-projects", organizationSlug, "breadcrumb"],
    });
  }
}
