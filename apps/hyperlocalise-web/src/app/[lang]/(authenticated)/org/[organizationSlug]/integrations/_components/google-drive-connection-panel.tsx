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

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { GOOGLE_DRIVE_PIPES_SLUG } from "@/lib/google-drive/constants";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";
import { IntegrationRow } from "@/packages/integrations/browsing-integrations/integration-row";
import { reconnectHintMessages } from "@/packages/integrations/browsing-integrations/reconnect-hint.messages";

import { googleDriveConnectionPanelMessages } from "./google-drive-connection-panel.messages";
import { GoogleDriveFolderManagement } from "./google-drive-folder-management";
import { usePipesStatus } from "./pipes-connection-panel";

const GOOGLE_DRIVE_OAUTH_WINDOW_NAME = "hyperlocalise-google-drive-oauth";
const GOOGLE_DRIVE_OAUTH_WINDOW_FEATURES = "width=520,height=720,scrollbars=yes,resizable=yes";
const PIPES_CONNECTED_MESSAGE = "hyperlocalise-pipes-connected";

function isPipesConnectedMessage(data: unknown): data is { type: string; provider: string } {
  return (
    typeof data === "object" &&
    data !== null &&
    "type" in data &&
    data.type === PIPES_CONNECTED_MESSAGE &&
    "provider" in data &&
    data.provider === GOOGLE_DRIVE_PIPES_SLUG
  );
}

export function GoogleDriveConnectionPanel({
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
  const statusQuery = usePipesStatus(organizationSlug, GOOGLE_DRIVE_PIPES_SLUG, expanded);
  const summary = useMemo(
    () => resolveWorkspaceIntegrationSummary(intl, GOOGLE_DRIVE_PIPES_SLUG),
    [intl],
  );
  const providerName = summary?.name ?? "Google Drive";
  const userCanManage = !disabled;
  const isConnected = Boolean(statusQuery.data?.connected);
  const needsReauthorization = Boolean(statusQuery.data?.needsReauthorization);

  const connect = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      let url = "";
      try {
        ({ url } = await goSvcClient.pipes.authorizeUrl(organizationSlug, GOOGLE_DRIVE_PIPES_SLUG));
      } catch {
        throw new Error(
          intl.formatMessage(googleDriveConnectionPanelMessages.authorizeUrlFailedToast),
        );
      }
      if (!url) {
        throw new Error(
          intl.formatMessage(googleDriveConnectionPanelMessages.authorizeUrlFailedToast),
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
      const opened = window.open(
        url,
        GOOGLE_DRIVE_OAUTH_WINDOW_NAME,
        GOOGLE_DRIVE_OAUTH_WINDOW_FEATURES,
      );
      if (!opened) {
        failure.show(intl.formatMessage(googleDriveConnectionPanelMessages.popupBlockedToast));
        return;
      }
      authWindowRef.current = opened;
    },
    onError: (error) => {
      authWindowRef.current?.close();
      authWindowRef.current = null;
      failure.show(
        intl.formatMessage(googleDriveConnectionPanelMessages.authorizeUrlFailedToast),
        error,
      );
    },
  });

  const disconnect = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      try {
        await goSvcClient.pipes.disconnect(organizationSlug, GOOGLE_DRIVE_PIPES_SLUG);
      } catch {
        throw new Error(intl.formatMessage(googleDriveConnectionPanelMessages.disconnectFailed));
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["pipes", organizationSlug, GOOGLE_DRIVE_PIPES_SLUG],
      });
      setExpanded(false);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onError: (error) => {
      failure.show(intl.formatMessage(googleDriveConnectionPanelMessages.disconnectFailed), error);
    },
  });

  const refreshAfterOAuth = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ["pipes", organizationSlug, GOOGLE_DRIVE_PIPES_SLUG],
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
    if (params.get("pipesCallback") !== GOOGLE_DRIVE_PIPES_SLUG) {
      return;
    }
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(
        { type: PIPES_CONNECTED_MESSAGE, provider: GOOGLE_DRIVE_PIPES_SLUG },
        window.location.origin,
      );
    }
    window.close();
  }, []);

  const handleConnect = useCallback(() => {
    const popup = window.open(
      "about:blank",
      GOOGLE_DRIVE_OAUTH_WINDOW_NAME,
      GOOGLE_DRIVE_OAUTH_WINDOW_FEATURES,
    );
    if (!popup) {
      failure.show(intl.formatMessage(googleDriveConnectionPanelMessages.popupBlockedToast));
      return;
    }
    authWindowRef.current = popup;
    connect.mutate();
  }, [connect, failure, intl]);

  const action = !userCanManage ? "view-only" : isConnected ? "manage" : "connect";
  const description = statusQuery.isError
    ? intl.formatMessage(googleDriveConnectionPanelMessages.loadErrorDescription)
    : needsReauthorization
      ? intl.formatMessage(reconnectHintMessages.reconnectHint, { providerName })
      : (summary?.detail ?? "");

  return (
    <IntegrationRow
      name={providerName}
      description={description}
      loadFailed={statusQuery.isError}
      failure={failure.notice}
      done={done.markAt()}
      icon={summary?.icon ? <SimpleBrandIcon icon={summary.icon} colored={isConnected} /> : null}
      iconMuted={!isConnected}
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
                {...reconnectHintMessages.reconnectHint}
                values={{ providerName }}
              />
            </TypographyP>
          ) : null}
          {isConnected ? (
            <>
              <GoogleDriveFolderManagement
                organizationSlug={organizationSlug}
                disabled={disabled}
              />
              {userCanManage ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disconnect.isPending}
                  onClick={() => disconnect.mutate()}
                >
                  <FormattedMessage {...googleDriveConnectionPanelMessages.disconnect} />
                </Button>
              ) : null}
            </>
          ) : null}
        </Rows>
      )}
    </IntegrationRow>
  );
}
