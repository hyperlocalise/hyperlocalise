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
import { useIntl } from "react-intl";

import { apiClient } from "@/lib/api-client-instance";
import { readApiResponseError } from "@/lib/api-error";
import { syncPageMessages as messages } from "@/packages/projects/tracking-syncs/sync-page.messages";

const RUNNING_POLL_MS = 5000;
// Picks up runs that a schedule or a push starts while the page is open.
const IDLE_POLL_MS = 60_000;

export function projectContentSourcesQueryKey(organizationSlug: string, projectId: string) {
  return ["project-content-sources", organizationSlug, projectId];
}

/** Everything that feeds a project, read again while something syncs. */
export function useProjectContentSources(
  organizationSlug: string,
  projectId: string,
  options: { enabled: boolean } = { enabled: true },
) {
  const intl = useIntl();
  return useQuery({
    queryKey: projectContentSourcesQueryKey(organizationSlug, projectId),
    enabled: options.enabled,
    queryFn: async () => {
      const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"][
        "content-sync"
      ].sources.$get({ param: { organizationSlug, projectId } });
      if (!response.ok) {
        throw await readApiResponseError(response, intl.formatMessage(messages.loadFailed));
      }
      return (await response.json()).contentSources;
    },
    refetchInterval: (query) =>
      query.state.data?.sources.some((source) => source.status === "running")
        ? RUNNING_POLL_MS
        : IDLE_POLL_MS,
  });
}
