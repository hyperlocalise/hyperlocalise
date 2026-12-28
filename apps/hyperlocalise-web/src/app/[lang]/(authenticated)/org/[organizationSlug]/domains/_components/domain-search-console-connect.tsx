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

import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAccessToken } from "@workos-inc/authkit-nextjs/components";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { PipesWidget } from "@/components/pipes-widget/pipes-widget";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import { GSC_PIPES_SLUG } from "@/lib/gsc/constants";
import { resolveWorkspaceIntegrationSummary } from "@/lib/integrations/workspace-integrations";
import { searchConsoleMessages as messages } from "@/packages/domains/following-search/search-console.messages";
import { integrationRowMessages } from "@/packages/integrations/browsing-integrations/integration-row.messages";
import { reconnectHintMessages } from "@/packages/integrations/browsing-integrations/reconnect-hint.messages";

import { usePipesStatus } from "../../integrations/_components/pipes-connection-panel";
import { pipesConnectionPanelMessages } from "../../integrations/_components/pipes-connection-panel.messages";

export function DomainSearchConsoleConnect({
  organizationSlug,
  linkedDomainId,
  canManageConnection,
}: {
  organizationSlug: string;
  linkedDomainId: string;
  canManageConnection: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { getAccessToken, loading: accessTokenLoading } = useAccessToken();
  const statusQuery = usePipesStatus(organizationSlug, GSC_PIPES_SLUG, canManageConnection);
  const previousStatus = useRef<{ connected: boolean; needsReauthorization: boolean } | null>(null);
  const summary = resolveWorkspaceIntegrationSummary(intl, GSC_PIPES_SLUG);
  const providerName = summary?.name ?? "Google Search Console";

  useEffect(() => {
    const connected = Boolean(statusQuery.data?.connected);
    const needsReauthorization = Boolean(statusQuery.data?.needsReauthorization);
    const previous = previousStatus.current;
    previousStatus.current = { connected, needsReauthorization };

    if (!previous) {
      return;
    }

    const justConnected = !previous.connected && connected;
    const justReauthorized = previous.needsReauthorization && !needsReauthorization && connected;
    if (!justConnected && !justReauthorized) {
      return;
    }

    void queryClient.invalidateQueries({
      queryKey: ["domain-search-console", organizationSlug, linkedDomainId],
    });
  }, [
    linkedDomainId,
    organizationSlug,
    queryClient,
    statusQuery.data?.connected,
    statusQuery.data?.needsReauthorization,
  ]);

  async function resolvePipesAuthToken() {
    const token = await getAccessToken();
    if (!token) {
      throw new Error(
        intl.formatMessage(pipesConnectionPanelMessages.tokenRequired, { providerName }),
      );
    }
    return token;
  }

  return (
    <Box
      display="flex"
      flexDirection="column"
      alignY="center"
      width="full"
      maxWidth="step"
      spacing="1.5u"
    >
      {canManageConnection ? (
        statusQuery.isLoading || accessTokenLoading ? (
          <Skeleton shape="control" height={9} width={48} />
        ) : (
          <Box display="grid" width="full" spacing="1.5u">
            {statusQuery.data?.needsReauthorization ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage
                  {...reconnectHintMessages.reconnectHint}
                  values={{ providerName }}
                />
              </TypographyP>
            ) : null}
            <PipesWidget provider={GSC_PIPES_SLUG} authToken={resolvePipesAuthToken} />
          </Box>
        )
      ) : (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...integrationRowMessages.adminsCanConnect} />
        </TypographyP>
      )}
      <Button
        size="sm"
        variant="outline"
        render={<OrgNavLink href={`/org/${organizationSlug}/integrations`} />}
      >
        <FormattedMessage {...messages.manageCta} />
      </Button>
    </Box>
  );
}
