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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { isApiResponseErrorCode, readApiResponseError } from "@/lib/api-error";
import { createApiClient } from "@/lib/api-client";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import {
  SlackInviteCard,
  SlackInviteCardSkeleton,
} from "@/packages/workspace/connecting-slack/slack-invite-card";
import { slackInviteCardMessages } from "@/packages/workspace/connecting-slack/slack-invite-card.messages";

const api = createApiClient();

export type SlackConnectInviteState = {
  available: boolean;
  invited: boolean;
  dismissed: boolean;
  canManage: boolean;
  lastInvitedAt: string | null;
  invitedEmailMasked: string | null;
};

function slackConnectQueryKey(organizationSlug: string) {
  return ["slack-connect", organizationSlug] as const;
}

async function fetchSlackConnectInvite(organizationSlug: string): Promise<SlackConnectInviteState> {
  const response = await api.api.orgs[":organizationSlug"]["slack-connect"].$get({
    param: { organizationSlug },
  });
  if (!response.ok) {
    throw await readApiResponseError(response, "Couldn't load Slack Connect invite");
  }

  const body = await response.json();
  return body.slackConnect;
}

export function SlackConnectInviteBanner({ organizationSlug }: { organizationSlug: string }) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const queryKey = slackConnectQueryKey(organizationSlug);

  const inviteQuery = useQuery({
    queryKey,
    queryFn: () => fetchSlackConnectInvite(organizationSlug),
  });

  const failure = useFailureNotice();
  const done = useDoneMark();
  const requestMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["slack-connect"].$post({
        param: { organizationSlug },
      });
      if (!response.ok) {
        throw await readApiResponseError(
          response,
          intl.formatMessage(slackInviteCardMessages.requestFailed),
        );
      }
      const body = await response.json();
      return body.slackConnect as SlackConnectInviteState;
    },
    onSuccess: (slackConnect) => {
      queryClient.setQueryData(queryKey, slackConnect);
      done.show(intl.formatMessage(doneMarkMessages.sent));
    },
    onError: (error) => {
      failure.show(
        intl.formatMessage(slackInviteCardMessages.requestFailed),
        isApiResponseErrorCode(error, "slack_connect_rate_limited")
          ? intl.formatMessage(slackInviteCardMessages.rateLimited)
          : error,
      );
    },
  });

  const dismissMutation = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const response = await api.api.orgs[":organizationSlug"]["slack-connect"].$patch({
        param: { organizationSlug },
        json: { dismissed: true },
      });
      if (!response.ok) {
        throw await readApiResponseError(response, "Couldn't dismiss Slack invite");
      }
      const body = await response.json();
      return body.slackConnect as SlackConnectInviteState;
    },
    onSuccess: (slackConnect) => {
      queryClient.setQueryData(queryKey, slackConnect);
    },
    onError: () => {
      failure.show(intl.formatMessage(slackInviteCardMessages.dismissFailed));
    },
  });

  if (inviteQuery.isLoading) {
    return <SlackInviteCardSkeleton />;
  }

  const slackConnect = inviteQuery.data;
  if (!slackConnect?.available || slackConnect.dismissed) {
    return null;
  }
  if (!slackConnect.canManage && !slackConnect.invited) {
    return null;
  }

  return (
    <SlackInviteCard
      logo={<IntegrationLogo src="/images/slack-logo.svg" className="size-4" />}
      invited={slackConnect.invited}
      canManage={slackConnect.canManage}
      isRequesting={requestMutation.isPending}
      isDismissing={dismissMutation.isPending}
      requestedLabel={done.labelAt()}
      failure={failure.notice}
      onDismiss={() => {
        dismissMutation.mutate();
      }}
      onRequest={() => {
        requestMutation.mutate();
      }}
    />
  );
}
