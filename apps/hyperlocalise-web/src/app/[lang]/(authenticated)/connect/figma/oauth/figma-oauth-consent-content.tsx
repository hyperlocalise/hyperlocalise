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
import { FormattedMessage, useIntl } from "react-intl";

import { OauthConsentCard } from "@/components/oauth-consent/oauth-consent-card";
import { OauthConsentPermissions } from "@/components/oauth-consent/oauth-consent-permissions";
import { OauthConsentWorkspaceField } from "@/components/oauth-consent/oauth-consent-workspace-field";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";

import { figmaOauthConsentMessages } from "./figma-oauth-consent.messages";

export type FigmaConsentWorkspaceOption = {
  organizationId: string;
  organizationName: string;
  organizationSlug: string | null;
};

const PERMISSIONS = [
  figmaOauthConsentMessages.permissionProjects,
  figmaOauthConsentMessages.permissionUpload,
  figmaOauthConsentMessages.permissionTranslations,
];

export function FigmaOauthConsentContent({
  hasRequest,
  workspaces,
  defaultOrganizationId,
}: {
  hasRequest: boolean;
  workspaces: FigmaConsentWorkspaceOption[];
  defaultOrganizationId: string | null;
}) {
  const intl = useIntl();

  return (
    <OauthConsentCard
      partnerLogoSrc="/images/figma-logo.svg"
      partnerLogoAlt={intl.formatMessage(figmaOauthConsentMessages.figmaLogoAlt)}
      title={<FormattedMessage {...figmaOauthConsentMessages.title} />}
      description={
        hasRequest ? (
          workspaces.length > 0 ? (
            <FormattedMessage {...figmaOauthConsentMessages.description} />
          ) : null
        ) : (
          <FormattedMessage {...figmaOauthConsentMessages.missingRequest} />
        )
      }
    >
      {hasRequest && workspaces.length === 0 ? (
        <Box tagName="p" textAlign="center" textSize="small" textTone="subtle" paddingTop="2u">
          <FormattedMessage {...figmaOauthConsentMessages.noWorkspaces} />
        </Box>
      ) : null}

      {hasRequest && workspaces.length > 0 ? (
        <form method="post" action="/api/oauth/figma/consent" className="mt-5 flex flex-col gap-4">
          <OauthConsentWorkspaceField
            workspaces={workspaces}
            defaultOrganizationId={defaultOrganizationId}
            label={<FormattedMessage {...figmaOauthConsentMessages.workspaceLabel} />}
            singleLabel={<FormattedMessage {...figmaOauthConsentMessages.singleWorkspaceLabel} />}
          />

          <OauthConsentPermissions
            title={<FormattedMessage {...figmaOauthConsentMessages.permissionsTitle} />}
            permissions={PERMISSIONS}
            note={<FormattedMessage {...figmaOauthConsentMessages.roleNote} />}
          />

          <Row spacing="1u" alignX="center" wrap="wrap" constrainChildren={false}>
            <Button type="submit">
              <FormattedMessage {...figmaOauthConsentMessages.allow} />
            </Button>
            <Button type="submit" variant="outline" formAction="/api/oauth/figma/deny">
              <FormattedMessage {...figmaOauthConsentMessages.deny} />
            </Button>
          </Row>
        </form>
      ) : null}
    </OauthConsentCard>
  );
}
