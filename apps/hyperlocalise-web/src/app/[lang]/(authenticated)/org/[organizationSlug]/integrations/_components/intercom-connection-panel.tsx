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
import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { buildAutomationsPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";
import {
  INTERCOM_PIPES_SLUG,
  intercomRestEndpointLabel,
  isIntercomRestEndpoint,
} from "@/lib/intercom/constants";

import { IntegrationLogo } from "@/components/integration-logo/integration-logo";
import { IntegrationRow } from "./integration-row";
import { intercomConnectionPanelMessages } from "./intercom-connection-panel.messages";
import { pipesConnectionPanelMessages } from "./pipes-connection-panel.messages";
import { usePipesStatus } from "./pipes-connection-panel";

export function IntercomConnectionPanel({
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
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const [expanded, setExpanded] = useState(false);
  const statusQuery = usePipesStatus(organizationSlug, INTERCOM_PIPES_SLUG, expanded);
  const summary = useMemo(
    () => resolveWorkspaceIntegrationSummary(intl, INTERCOM_PIPES_SLUG),
    [intl],
  );
  const providerName = summary?.name ?? "Intercom";
  const userCanManage = !disabled;
  const isConnected = Boolean(statusQuery.data?.connected);
  const needsReauthorization = Boolean(statusQuery.data?.needsReauthorization);
  const apiKeyLast4 = statusQuery.data?.apiKeyLast4 ?? null;
  const detailsQuery = useQuery({
    queryKey: ["intercom-help-centers", organizationSlug],
    enabled: expanded && isConnected && !goSvcLoading,
    queryFn: async ({ signal }) => {
      try {
        const body = await goSvcClient.cms.listIntercomHelpCenters(organizationSlug, { signal });
        return {
          restEndpoint: isIntercomRestEndpoint(body.restEndpoint) ? body.restEndpoint : null,
          helpCenters: body.helpCenters,
        };
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(
            error,
            intl.formatMessage(intercomConnectionPanelMessages.helpCentersFailed),
          ),
        );
      }
    },
  });
  const helpCenters = detailsQuery.data?.helpCenters ?? [];
  const restEndpoint = detailsQuery.data?.restEndpoint ?? null;

  const connect = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      let url = "";
      try {
        ({ url } = await goSvcClient.pipes.authorizeUrl(organizationSlug, INTERCOM_PIPES_SLUG));
      } catch {
        throw new Error(
          intl.formatMessage(intercomConnectionPanelMessages.authorizeUrlFailedToast),
        );
      }
      if (!url) {
        throw new Error(
          intl.formatMessage(intercomConnectionPanelMessages.authorizeUrlFailedToast),
        );
      }
      return url;
    },
    onSuccess: (url) => {
      window.location.href = url;
    },
    onError: (error) => {
      failure.show(
        intl.formatMessage(intercomConnectionPanelMessages.authorizeUrlFailedToast),
        error,
      );
    },
  });

  const disconnect = useMutation({
    onMutate: failure.clear,
    mutationFn: async () => {
      try {
        await goSvcClient.pipes.disconnect(organizationSlug, INTERCOM_PIPES_SLUG);
      } catch {
        throw new Error(intl.formatMessage(intercomConnectionPanelMessages.disconnectFailed));
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["pipes", organizationSlug, INTERCOM_PIPES_SLUG],
      });
      setExpanded(false);
      done.show(intl.formatMessage(doneMarkMessages.disconnected));
    },
    onError: (error) => {
      failure.show(intl.formatMessage(intercomConnectionPanelMessages.disconnectFailed), error);
    },
  });

  const handleConnect = useCallback(() => {
    connect.mutate();
  }, [connect]);

  const action = !userCanManage ? "view-only" : isConnected ? "manage" : "connect";
  const description = statusQuery.isError
    ? intl.formatMessage(intercomConnectionPanelMessages.loadErrorDescription)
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
      icon={<IntegrationLogo src={summary?.logoSrc ?? "/images/intercom-logo.svg"} />}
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
                {...pipesConnectionPanelMessages.reconnectHint}
                values={{ providerName }}
              />
            </TypographyP>
          ) : null}
          <Box padding="1.5u" background="canvas" border="standard" borderRadius="standard">
            <Rows spacing="1u">
              <TypographyP size="small" weight="medium" tone="content">
                <FormattedMessage {...intercomConnectionPanelMessages.connectedStatus} />
              </TypographyP>
              {apiKeyLast4 ? (
                <TypographyP size="xsmall" tone="subtle">
                  {intl.formatMessage(intercomConnectionPanelMessages.tokenSuffix, {
                    suffix: apiKeyLast4,
                  })}
                </TypographyP>
              ) : null}
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...intercomConnectionPanelMessages.connectedDescription} />
              </TypographyP>
              {isConnected && detailsQuery.isPending ? <Skeleton height={4} width={32} /> : null}
              {restEndpoint ? (
                <TypographyP size="xsmall" tone="subtle">
                  {intl.formatMessage(intercomConnectionPanelMessages.regionLabel, {
                    region: intercomRestEndpointLabel(restEndpoint),
                  })}
                </TypographyP>
              ) : null}
              {helpCenters.length > 0 ? (
                <Rows spacing="0.5u">
                  <TypographyP size="xsmall" weight="medium" tone="content">
                    <FormattedMessage {...intercomConnectionPanelMessages.helpCentersLabel} />
                  </TypographyP>
                  {helpCenters.map((helpCenter) => (
                    <TypographyP key={helpCenter.id} size="small" tone="content">
                      {helpCenter.displayName}
                    </TypographyP>
                  ))}
                </Rows>
              ) : detailsQuery.isSuccess ? (
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...intercomConnectionPanelMessages.noHelpCenters} />
                </TypographyP>
              ) : detailsQuery.isError ? (
                <TypographyP size="small" tone="critical">
                  {detailsQuery.error.message}
                </TypographyP>
              ) : null}
            </Rows>
          </Box>
          <Row spacing="1u" wrap="wrap" constrainChildren={false}>
            <Button
              variant="outline"
              size="sm"
              render={<Link href={buildAutomationsPath(organizationSlug)} />}
            >
              <FormattedMessage {...intercomConnectionPanelMessages.openAutomations} />
            </Button>
            {userCanManage ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => disconnect.mutate()}
                pending={disconnect.isPending}
                pendingLabel={
                  <FormattedMessage {...intercomConnectionPanelMessages.disconnecting} />
                }
              >
                <FormattedMessage {...intercomConnectionPanelMessages.disconnect} />
              </Button>
            ) : null}
          </Row>
        </Rows>
      )}
    </IntegrationRow>
  );
}
