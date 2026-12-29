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
import { FormattedMessage } from "react-intl";

import { OauthConsentCard } from "@/components/oauth-consent/oauth-consent-card";
import { OauthConsentPermissions } from "@/components/oauth-consent/oauth-consent-permissions";
import {
  type OauthConsentWorkspace,
  OauthConsentWorkspaceField,
} from "@/components/oauth-consent/oauth-consent-workspace-field";
import { IntegrationsIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { mcpOauthConsentMessages } from "./mcp-oauth-consent.messages";

export type McpConsentRequest = {
  /** What the app calls itself. Nobody has checked it, so the page also names `returnHost`. */
  clientName: string | null;
  returnHost: string;
  allowAction: string;
  denyAction: string;
};

const PERMISSIONS = [
  mcpOauthConsentMessages.permissionRead,
  mcpOauthConsentMessages.permissionWrite,
  mcpOauthConsentMessages.permissionAi,
];

export function McpOauthConsentContent({
  request,
  workspaces,
  defaultOrganizationId,
}: {
  /** Null when the sign-in request is missing or has expired. */
  request: McpConsentRequest | null;
  workspaces: OauthConsentWorkspace[];
  defaultOrganizationId: string | null;
}) {
  return (
    <OauthConsentCard
      partnerIcon={<IntegrationsIcon aria-hidden className="size-6 text-foreground" />}
      title={
        request?.clientName ? (
          <FormattedMessage
            {...mcpOauthConsentMessages.title}
            values={{ clientName: request.clientName }}
          />
        ) : (
          <FormattedMessage {...mcpOauthConsentMessages.unnamedTitle} />
        )
      }
      description={
        request ? (
          workspaces.length > 0 ? (
            <FormattedMessage {...mcpOauthConsentMessages.description} />
          ) : (
            <FormattedMessage {...mcpOauthConsentMessages.noWorkspaces} />
          )
        ) : (
          <FormattedMessage {...mcpOauthConsentMessages.missingRequest} />
        )
      }
    >
      {request ? (
        <form method="post" action={request.allowAction} className="mt-6 flex flex-col gap-4">
          {workspaces.length > 0 ? (
            <>
              <OauthConsentWorkspaceField
                workspaces={workspaces}
                defaultOrganizationId={defaultOrganizationId}
                label={<FormattedMessage {...mcpOauthConsentMessages.workspaceLabel} />}
                singleLabel={<FormattedMessage {...mcpOauthConsentMessages.singleWorkspaceLabel} />}
              />
              <OauthConsentPermissions
                title={<FormattedMessage {...mcpOauthConsentMessages.permissionsTitle} />}
                permissions={PERMISSIONS}
                note={<FormattedMessage {...mcpOauthConsentMessages.roleNote} />}
              />
            </>
          ) : null}

          <Row spacing="1u" alignX="center" wrap="wrap" constrainChildren={false}>
            {workspaces.length > 0 ? (
              <Button type="submit">
                <FormattedMessage {...mcpOauthConsentMessages.allow} />
              </Button>
            ) : null}
            <Button type="submit" variant="outline" formAction={request.denyAction}>
              <FormattedMessage {...mcpOauthConsentMessages.deny} />
            </Button>
          </Row>
          <Box textAlign="center">
            <Text size="small" tone="subtle" breakBehavior="anywhere">
              <FormattedMessage
                {...mcpOauthConsentMessages.returnTo}
                values={{ host: request.returnHost }}
              />
            </Text>
          </Box>
        </form>
      ) : null}
    </OauthConsentCard>
  );
}
