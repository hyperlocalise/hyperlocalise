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
import type { ReactNode } from "react";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { IconTile } from "@/components/ui/icon-tile";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { isApiResponseErrorCode, readApiResponseError } from "@/lib/api-error";
import { createApiClient } from "@/lib/api-client";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { slackConnectInviteBannerMessages } from "./slack-connect-invite-banner.messages";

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

export function SlackConnectInviteBannerView({
  invited,
  canManage = true,
  isRequesting = false,
  isDismissing = false,
  requestedLabel,
  failure,
  onDismiss,
  onRequest,
}: {
  invited: boolean;
  canManage?: boolean;
  isRequesting?: boolean;
  isDismissing?: boolean;
  /** Says on the button that the invite was just sent. */
  requestedLabel?: string | null;
  /** Says that a button did not work, under the buttons. */
  failure?: ReactNode;
  onDismiss: () => void;
  onRequest: () => void;
}) {
  return (
    <div className="flex h-full w-full flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 lg:w-[380px] lg:shrink-0">
      <Row spacing="1u" alignY="center">
        <IconTile tone="outline" size="sm">
          <IntegrationLogo src="/images/slack-logo.svg" className="size-4" />
        </IconTile>
        <TypographyP minWidth="0" weight="medium" size="small" tone="content">
          {invited ? (
            <FormattedMessage {...slackConnectInviteBannerMessages.invitedTitle} />
          ) : (
            <FormattedMessage {...slackConnectInviteBannerMessages.createTitle} />
          )}
        </TypographyP>
      </Row>
      <TypographyP size="small" tone="subtle">
        {invited ? (
          <FormattedMessage {...slackConnectInviteBannerMessages.invitedDescription} />
        ) : (
          <FormattedMessage {...slackConnectInviteBannerMessages.createDescription} />
        )}
      </TypographyP>
      {canManage ? (
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <Button
            type="button"
            pending={isRequesting}
            pendingLabel={<FormattedMessage {...slackConnectInviteBannerMessages.requesting} />}
            done={requestedLabel}
            disabled={isDismissing}
            onClick={onRequest}
          >
            <FormattedMessage {...slackConnectInviteBannerMessages.requestInvite} />
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={isDismissing || isRequesting}
            onClick={onDismiss}
          >
            <FormattedMessage {...slackConnectInviteBannerMessages.dismiss} />
          </Button>
        </Row>
      ) : null}
      {failure}
    </div>
  );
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
          intl.formatMessage(slackConnectInviteBannerMessages.requestFailed),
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
        intl.formatMessage(slackConnectInviteBannerMessages.requestFailed),
        isApiResponseErrorCode(error, "slack_connect_rate_limited")
          ? intl.formatMessage(slackConnectInviteBannerMessages.rateLimited)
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
      failure.show(intl.formatMessage(slackConnectInviteBannerMessages.dismissFailed));
    },
  });

  if (inviteQuery.isLoading) {
    return (
      <div
        role="status"
        className="flex h-full w-full flex-col gap-3 rounded-xl border border-border bg-card p-4 lg:w-[380px] lg:shrink-0"
        aria-busy="true"
        aria-label={intl.formatMessage(slackConnectInviteBannerMessages.loadingLabel)}
      >
        <Row spacing="1.5u" alignY="start">
          <Skeleton shape="control" size={10} fixed />
          <Box display="flex" flexSize="grow" flexDirection="column" spacing="1u">
            <Skeleton height={4} width={40} maxWidth="full" />
            <Skeleton height={3} width={56} maxWidth="full" />
          </Box>
        </Row>
        <Skeleton height={9} width={32} />
      </div>
    );
  }

  const slackConnect = inviteQuery.data;
  if (!slackConnect?.available || slackConnect.dismissed) {
    return null;
  }
  if (!slackConnect.canManage && !slackConnect.invited) {
    return null;
  }

  return (
    <SlackConnectInviteBannerView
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
