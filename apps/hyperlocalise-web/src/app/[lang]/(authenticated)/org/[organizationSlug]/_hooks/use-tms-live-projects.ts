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
import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { useQuery } from "@tanstack/react-query";

import type { GoSvcTmsApi } from "@/lib/go-svc/go-svc-tms-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { loadTmsLiveList } from "@/lib/providers/jobs/tms-provider-list-fetch";

import type { ApiProject } from "../projects/_components/project-list";

export const tmsLiveProjectsQueryKey = (organizationSlug: string) =>
  ["translation-projects", organizationSlug, "tms-live"] as const;

export async function fetchTmsLiveProjects(tmsApi: GoSvcTmsApi, organizationSlug: string) {
  return loadTmsLiveList(
    async () => (await tmsApi.listProjects<ApiProject>(organizationSlug)).projects,
    "Couldn't load TMS projects",
  );
}

export function useTmsLiveProjects(organizationSlug: string, options?: { enabled?: boolean }) {
  const externalTmsEnabled = useExternalTmsEnabled();
  const enabled = externalTmsEnabled && (options?.enabled ?? true);
  const { client: goSvcClient } = useGoSvcClient();
  return useQuery({
    queryKey: tmsLiveProjectsQueryKey(organizationSlug),
    enabled,
    // Without external TMS access there are none, and nothing is left to load.
    placeholderData: externalTmsEnabled ? undefined : [],
    select: (projects) => (enabled ? projects : []),
    queryFn: () => fetchTmsLiveProjects(goSvcClient.tms, organizationSlug),
  });
}
