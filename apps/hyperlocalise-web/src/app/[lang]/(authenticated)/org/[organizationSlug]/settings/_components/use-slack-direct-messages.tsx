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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { createApiClient } from "@/lib/api-client";
import { isApiResponseErrorCode, readApiResponseError } from "@/lib/api-error";
import { slackChannelMessages as messages } from "@/packages/workspace/setting-preferences/slack-channel.messages";
import type { SlackChannelProps } from "@/packages/workspace/setting-preferences/notification-preferences-form";

const slackRoute = createApiClient().api.orgs[":organizationSlug"]["slack-direct-messages"];

type SlackAction = "$get" | "$post" | "$delete";

/** Whether someone gets their notifications in Slack, and turning that on and off. */
export function useSlackDirectMessages({
  organizationSlug,
  userEmail,
}: {
  organizationSlug: string;
  userEmail: string;
}): { slack?: SlackChannelProps; loadFailed: boolean; retry: () => void; retrying: boolean } {
  const intl = useIntl();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();
  const queryKey = ["slack-direct-messages", organizationSlug] as const;

  async function ask(action: SlackAction) {
    const response = await slackRoute[action]({ param: { organizationSlug } });
    if (!response.ok) {
      throw await readApiResponseError(response, intl.formatMessage(messages.loadError));
    }
    return (await response.json()).slackDirectMessages;
  }

  function reason(error: unknown) {
    if (isApiResponseErrorCode(error, "slack_account_not_found")) {
      return intl.formatMessage(messages.accountNotFound, { email: userEmail });
    }
    if (isApiResponseErrorCode(error, "slack_unavailable")) {
      return intl.formatMessage(messages.noAnswer);
    }
    return error;
  }

  const status = useQuery({ queryKey, queryFn: () => ask("$get") });
  const change = useMutation({
    mutationFn: ask,
    onMutate: () => failure.clear(),
    onSuccess: (slack) => queryClient.setQueryData(queryKey, slack),
    onError: (error, action) => {
      failure.show(
        intl.formatMessage(action === "$post" ? messages.connectError : messages.disconnectError),
        reason(error),
      );
      // The workspace's Slack may have been disconnected meanwhile.
      if (isApiResponseErrorCode(error, "slack_not_connected")) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });

  const load = {
    loadFailed: status.isLoadingError,
    retry: () => void status.refetch(),
    retrying: status.isFetching,
  };
  if (!status.data) return load;

  const { available, connected, teamName, canConnectWorkspace } = status.data;
  const connectedState = connected ? "connected" : "ready";
  return {
    ...load,
    slack: {
      state: available ? connectedState : "unavailable",
      teamName,
      pending: change.isPending,
      onConnect: () => change.mutate("$post"),
      onDisconnect: () => change.mutate("$delete"),
      setUpLink: canConnectWorkspace ? (
        <OrgNavLink href={`/org/${organizationSlug}/integrations`} />
      ) : undefined,
      notice: failure.notice,
    },
  };
}
