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
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { siBitbucket } from "simple-icons";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import { BITBUCKET_PIPES_SLUG } from "@/lib/bitbucket/constants";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { IntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";

import { bitbucketConnectionPanelMessages as messages } from "./bitbucket-connection-panel.messages";

const SIGN_IN_WINDOW_NAME = "hyperlocalise-bitbucket-sign-in";
const SIGN_IN_WINDOW_WIDTH = 520;
const SIGN_IN_WINDOW_HEIGHT = 720;
const PIPES_CONNECTED_MESSAGE = "hyperlocalise-pipes-connected";

export const bitbucketConnectionQueryKey = (organizationSlug: string) =>
  ["bitbucket", organizationSlug, "connection"] as const;

function openSignInWindow(url: string): Window | null {
  const left = Math.round(window.screenX + (window.outerWidth - SIGN_IN_WINDOW_WIDTH) / 2);
  const top = Math.round(window.screenY + (window.outerHeight - SIGN_IN_WINDOW_HEIGHT) / 2);
  return window.open(
    url,
    SIGN_IN_WINDOW_NAME,
    `popup=yes,width=${SIGN_IN_WINDOW_WIDTH},height=${SIGN_IN_WINDOW_HEIGHT},left=${left},top=${top},scrollbars=yes,resizable=yes`,
  );
}

function isConnectedMessage(data: unknown): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    "type" in data &&
    data.type === PIPES_CONNECTED_MESSAGE &&
    "provider" in data &&
    data.provider === BITBUCKET_PIPES_SLUG
  );
}

/** The workspace's shared Bitbucket connection; null when this person's role can't see it. */
export function useBitbucketConnection(organizationSlug: string) {
  const { client: goSvcClient, loading } = useGoSvcClient();
  return useQuery({
    queryKey: bitbucketConnectionQueryKey(organizationSlug),
    enabled: !loading,
    queryFn: async () => {
      try {
        const body = await goSvcClient.devTools.getBitbucketConnection(organizationSlug);
        return body.bitbucketConnection;
      } catch (error) {
        if (error instanceof GoSvcClientError && error.status === 403) {
          return null;
        }
        throw error;
      }
    },
  });
}

/**
 * Bitbucket Cloud for the whole workspace: an admin signs in once and every project sync uses
 * that account, with nobody signed in.
 */
export function BitbucketConnectionPanel({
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
  const signInWindowRef = useRef<Window | null>(null);
  const statusQuery = useBitbucketConnection(organizationSlug);
  const status = statusQuery.data ?? null;
  const userCanManage = !disabled;
  const isConnected = Boolean(status?.connected) && !status?.needsReconnect;

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: bitbucketConnectionQueryKey(organizationSlug),
    });
    // The project Sync panels list repositories through this connection.
    await queryClient.invalidateQueries({ queryKey: ["project-content-sync", organizationSlug] });
  }, [organizationSlug, queryClient]);

  const connect = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      const body = await goSvcClient.devTools
        .bitbucketAuthorizeUrl(organizationSlug)
        .catch(() => null);
      if (!body?.url) {
        throw new Error(intl.formatMessage(messages.connectFailed));
      }
      return body.url;
    },
    onSuccess: (url) => {
      const opened = signInWindowRef.current;
      if (opened && !opened.closed) {
        opened.location.href = url;
        return;
      }
      const popup = openSignInWindow(url);
      if (!popup) {
        failure.show(intl.formatMessage(messages.popupBlocked));
        return;
      }
      signInWindowRef.current = popup;
    },
    onError: (error) => {
      signInWindowRef.current?.close();
      signInWindowRef.current = null;
      failure.show(intl.formatMessage(messages.connectFailed), error);
    },
  });

  const disconnect = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      try {
        await goSvcClient.devTools.disconnectBitbucket(organizationSlug);
      } catch (error) {
        throw new Error(intl.formatMessage(messages.disconnectFailed), { cause: error });
      }
    },
    onSuccess: async () => {
      await refresh();
      setExpanded(false);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onError: (error) => {
      failure.show(intl.formatMessage(messages.disconnectFailed), error);
    },
  });

  // The sign-in window lands back on Integrations, tells this page, and closes.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("pipesCallback") !== BITBUCKET_PIPES_SLUG) {
      return;
    }
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(
        { type: PIPES_CONNECTED_MESSAGE, provider: BITBUCKET_PIPES_SLUG },
        window.location.origin,
      );
      window.close();
    }
  }, []);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.origin === window.location.origin && isConnectedMessage(event.data)) {
        void refresh();
        setExpanded(true);
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [refresh]);

  // A window closed without finishing still refreshes, so a finished sign-in is never missed.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const popup = signInWindowRef.current;
      if (popup?.closed) {
        signInWindowRef.current = null;
        void refresh();
      }
    }, 800);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const handleConnect = useCallback(() => {
    // Opened on the click itself, so the browser doesn't block it while the address loads.
    const popup = openSignInWindow("about:blank");
    if (!popup) {
      failure.show(intl.formatMessage(messages.popupBlocked));
      return;
    }
    signInWindowRef.current = popup;
    connect.mutate();
  }, [connect, failure, intl]);

  const description = statusQuery.isError
    ? intl.formatMessage(messages.loadError)
    : status?.connectorLeft
      ? intl.formatMessage(messages.connectorLeftDescription)
      : status?.needsReconnect
        ? intl.formatMessage(messages.reconnectDescription)
        : isConnected
          ? status?.accountName
            ? intl.formatMessage(messages.connectedAsDescription, { account: status.accountName })
            : intl.formatMessage(messages.connectedDescription)
          : intl.formatMessage(messages.description);
  const action = !userCanManage ? "view-only" : isConnected ? "manage" : "connect";

  return (
    <IntegrationRow
      name={intl.formatMessage(messages.name)}
      description={description}
      loadFailed={statusQuery.isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={<SimpleBrandIcon icon={siBitbucket} colored={isConnected} />}
      action={action}
      expanded={expanded}
      onExpandedChange={setExpanded}
      onConnect={handleConnect}
      isConnecting={connect.isPending}
      isLoading={statusQuery.isPending}
      isLast={isLast}
    >
      <Rows spacing="2u">
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.sharedHint} />
        </TypographyP>
        {userCanManage ? (
          <Rows spacing="1u" align="start">
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.disconnectHint} />
            </TypographyP>
            <Button
              type="button"
              variant="outline"
              size="sm"
              pending={disconnect.isPending}
              pendingLabel={<FormattedMessage {...messages.disconnecting} />}
              onClick={() => disconnect.mutate()}
            >
              <FormattedMessage {...messages.disconnect} />
            </Button>
          </Rows>
        ) : null}
      </Rows>
    </IntegrationRow>
  );
}
