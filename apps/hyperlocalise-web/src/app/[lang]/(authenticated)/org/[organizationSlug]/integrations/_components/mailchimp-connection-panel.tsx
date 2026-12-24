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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";
import { MAILCHIMP_PIPES_SLUG } from "@/lib/mailchimp/constants";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { IntegrationRow } from "./integration-row";
import { pipesConnectionPanelMessages } from "./pipes-connection-panel.messages";
import { usePipesStatus } from "./pipes-connection-panel";
import { mailchimpConnectionPanelMessages } from "./mailchimp-connection-panel.messages";

const MAILCHIMP_OAUTH_WINDOW_NAME = "hyperlocalise-mailchimp-oauth";
const MAILCHIMP_OAUTH_WINDOW_WIDTH = 520;
const MAILCHIMP_OAUTH_WINDOW_HEIGHT = 720;
const PIPES_CONNECTED_MESSAGE = "hyperlocalise-pipes-connected";

function openMailchimpOAuthWindow(url: string): Window | null {
  const width = MAILCHIMP_OAUTH_WINDOW_WIDTH;
  const height = MAILCHIMP_OAUTH_WINDOW_HEIGHT;
  const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
  const top = Math.round(window.screenY + (window.outerHeight - height) / 2);
  const popup = window.open(
    url,
    MAILCHIMP_OAUTH_WINDOW_NAME,
    `popup=yes,width=${width},height=${height},left=${left},top=${top},screenX=${left},screenY=${top},scrollbars=yes,resizable=yes`,
  );
  if (!popup) {
    return null;
  }
  try {
    popup.moveTo(left, top);
  } catch {
    // A cross-origin authorize page rejects moveTo. left and top are already in the feature string.
  }
  return popup;
}

function isPipesConnectedMessage(data: unknown): data is { type: string; provider: string } {
  return (
    typeof data === "object" &&
    data !== null &&
    "type" in data &&
    data.type === PIPES_CONNECTED_MESSAGE &&
    "provider" in data &&
    data.provider === MAILCHIMP_PIPES_SLUG
  );
}

export function MailchimpConnectionPanel({
  organizationSlug,
  disabled,
  isLast = false,
}: {
  organizationSlug: string;
  disabled?: boolean;
  isLast?: boolean;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const done = useDoneMark();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [expanded, setExpanded] = useState(false);
  const authWindowRef = useRef<Window | null>(null);
  const statusQuery = usePipesStatus(organizationSlug, MAILCHIMP_PIPES_SLUG, expanded);
  const summary = useMemo(
    () => resolveWorkspaceIntegrationSummary(intl, MAILCHIMP_PIPES_SLUG),
    [intl],
  );
  const providerName = summary?.name ?? "Mailchimp";
  const userCanManage = !disabled;
  const isConnected = Boolean(statusQuery.data?.connected);
  const needsReauthorization = Boolean(statusQuery.data?.needsReauthorization);

  const connect = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      let url = "";
      try {
        ({ url } = await goSvcClient.pipes.authorizeUrl(organizationSlug, MAILCHIMP_PIPES_SLUG));
      } catch {
        throw new Error(
          intl.formatMessage(mailchimpConnectionPanelMessages.authorizeUrlFailedToast),
        );
      }
      if (!url) {
        throw new Error(
          intl.formatMessage(mailchimpConnectionPanelMessages.authorizeUrlFailedToast),
        );
      }
      return url;
    },
    onSuccess: (url) => {
      const popup = authWindowRef.current;
      if (popup && !popup.closed) {
        popup.location.href = url;
        return;
      }
      const opened = openMailchimpOAuthWindow(url);
      if (!opened) {
        failure.show(intl.formatMessage(mailchimpConnectionPanelMessages.popupBlockedToast));
        return;
      }
      authWindowRef.current = opened;
    },
    onError: (error) => {
      authWindowRef.current?.close();
      authWindowRef.current = null;
      failure.show(
        intl.formatMessage(mailchimpConnectionPanelMessages.authorizeUrlFailedToast),
        error,
      );
    },
  });

  const disconnect = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      try {
        await goSvcClient.pipes.disconnect(organizationSlug, MAILCHIMP_PIPES_SLUG);
      } catch {
        throw new Error(intl.formatMessage(mailchimpConnectionPanelMessages.disconnectFailed));
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["pipes", organizationSlug, MAILCHIMP_PIPES_SLUG],
      });
      setExpanded(false);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onError: (error) => {
      failure.show(intl.formatMessage(mailchimpConnectionPanelMessages.disconnectFailed), error);
    },
  });

  const refreshAfterOAuth = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ["pipes", organizationSlug, MAILCHIMP_PIPES_SLUG],
    });
    setExpanded(true);
  }, [organizationSlug, queryClient]);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) {
        return;
      }
      if (!isPipesConnectedMessage(event.data)) {
        return;
      }
      void refreshAfterOAuth();
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [refreshAfterOAuth]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const popup = authWindowRef.current;
      if (!popup || !popup.closed) {
        return;
      }
      authWindowRef.current = null;
      void refreshAfterOAuth();
    }, 800);
    return () => window.clearInterval(timer);
  }, [refreshAfterOAuth]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("pipesCallback") !== MAILCHIMP_PIPES_SLUG) {
      return;
    }
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(
        { type: PIPES_CONNECTED_MESSAGE, provider: MAILCHIMP_PIPES_SLUG },
        window.location.origin,
      );
    }
    window.close();
  }, []);

  const handleConnect = useCallback(() => {
    const popup = openMailchimpOAuthWindow("about:blank");
    if (!popup) {
      failure.show(intl.formatMessage(mailchimpConnectionPanelMessages.popupBlockedToast));
      return;
    }
    authWindowRef.current = popup;
    connect.mutate();
  }, [connect, failure, intl]);

  const action = !userCanManage ? "view-only" : isConnected ? "manage" : "connect";
  const description = statusQuery.isError
    ? intl.formatMessage(mailchimpConnectionPanelMessages.loadErrorDescription)
    : needsReauthorization
      ? intl.formatMessage(pipesConnectionPanelMessages.reconnectHint, { providerName })
      : (summary?.detail ?? "");

  return (
    <IntegrationRow
      name={providerName}
      description={description}
      loadFailed={statusQuery.isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={<IntegrationLogo src={summary?.logoSrc ?? "/images/mailchimp-logo.svg"} />}
      action={action}
      expanded={expanded}
      onExpandedChange={setExpanded}
      onConnect={handleConnect}
      isConnecting={connect.isPending}
      isLoading={statusQuery.isLoading}
      isLast={isLast}
    >
      {statusQuery.isLoading ? (
        <Skeleton shape="control" height={16} />
      ) : (
        <Rows spacing="2u">
          {needsReauthorization ? (
            <TypographyP size="small" tone="subtle">
              <FormattedMessage
                {...pipesConnectionPanelMessages.reconnectHint}
                values={{ providerName }}
              />
            </TypographyP>
          ) : null}
          {isConnected && userCanManage ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              pending={disconnect.isPending}
              pendingLabel={
                <FormattedMessage {...mailchimpConnectionPanelMessages.disconnecting} />
              }
              onClick={() => disconnect.mutate()}
            >
              <FormattedMessage {...mailchimpConnectionPanelMessages.disconnect} />
            </Button>
          ) : null}
        </Rows>
      )}
    </IntegrationRow>
  );
}
