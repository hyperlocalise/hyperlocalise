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

import { apiClient } from "@/lib/api-client-instance";

/** A Slack channel a Send Slack message step can post to. */
export type SlackChannelOption = { id: string; name: string; isPrivate: boolean };

const SLACK_CHANNELS_STALE_MS = 5 * 60_000;

/** A channel's name as Slack writes it, with one leading `#`. */
export function slackChannelLabel(name: string): string {
  return `#${name.replace(/^#+/, "")}`;
}

/**
 * The workspace's Slack channels, for the channel picker. A workspace without Slack, or whose
 * connection cannot list channels, gives none, and the picker falls back to a typed channel ID.
 */
export function useSlackChannelOptions(organizationSlug?: string) {
  return useQuery({
    queryKey: ["visual-workflow-slack-channels", organizationSlug],
    enabled: Boolean(organizationSlug),
    staleTime: SLACK_CHANNELS_STALE_MS,
    retry: false,
    queryFn: async ({ signal }): Promise<SlackChannelOption[]> => {
      const response = await apiClient.api.orgs[":organizationSlug"][
        "visual-workflow-slack-channels"
      ].$get({ param: { organizationSlug: organizationSlug! } }, { init: { signal } });
      if (response.status !== 200) return [];
      const body = await response.json();
      return body.channels;
    },
  });
}
