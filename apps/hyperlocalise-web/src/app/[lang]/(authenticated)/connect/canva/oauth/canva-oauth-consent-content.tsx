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
import { useId, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  OauthConsentCard,
  OauthConsentSelectField,
} from "@/components/oauth-consent/oauth-consent-card";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";

import { canvaOauthConsentMessages } from "./canva-oauth-consent.messages";

type ConsentWorkspaceOption = {
  organizationId: string;
  organizationName: string;
  organizationSlug: string | null;
};

function formatWorkspaceOptionLabel(name: string, slug: string | null): string {
  return slug ? `${name} (${slug})` : name;
}

export function CanvaOauthConsentContent({
  hasRequest,
  workspaces,
  defaultOrganizationId,
}: {
  hasRequest: boolean;
  workspaces: ConsentWorkspaceOption[];
  defaultOrganizationId: string | null;
}) {
  const intl = useIntl();
  const workspaceFieldId = useId();
  const defaultWorkspaceId =
    defaultOrganizationId && workspaces.some((w) => w.organizationId === defaultOrganizationId)
      ? defaultOrganizationId
      : (workspaces[0]?.organizationId ?? "");
  const [organizationId, setOrganizationId] = useState(defaultWorkspaceId);
  const workspaceOptions = workspaces.map((workspace) => ({
    value: workspace.organizationId,
    label: formatWorkspaceOptionLabel(workspace.organizationName, workspace.organizationSlug),
  }));

  return (
    <OauthConsentCard
      partnerLogoSrc="/images/canva-logo.svg"
      partnerLogoAlt={intl.formatMessage(canvaOauthConsentMessages.canvaLogoAlt)}
      title={<FormattedMessage {...canvaOauthConsentMessages.title} />}
      description={
        hasRequest ? (
          <FormattedMessage {...canvaOauthConsentMessages.description} />
        ) : (
          <FormattedMessage {...canvaOauthConsentMessages.missingRequest} />
        )
      }
    >
      {hasRequest && workspaces.length > 0 ? (
        <form method="post" action="/api/oauth/canva/consent" className="mt-5 flex flex-col gap-4">
          <label
            htmlFor={workspaceFieldId}
            className="flex flex-col gap-2 text-start text-sm font-medium text-foreground"
          >
            <FormattedMessage {...canvaOauthConsentMessages.workspaceLabel} />
            <OauthConsentSelectField
              fieldId={workspaceFieldId}
              name="organizationId"
              value={organizationId}
              onValueChange={setOrganizationId}
              options={workspaceOptions}
            />
          </label>
          <Row spacing="1u" alignX="center" wrap="wrap" constrainChildren={false}>
            <Button type="submit">
              <FormattedMessage {...canvaOauthConsentMessages.allow} />
            </Button>
            <Button type="submit" variant="outline" formAction="/api/oauth/canva/deny">
              <FormattedMessage {...canvaOauthConsentMessages.deny} />
            </Button>
          </Row>
        </form>
      ) : hasRequest ? (
        <Box tagName="p" textAlign="center" textSize="small" textTone="subtle" paddingTop="2.5u">
          <FormattedMessage {...canvaOauthConsentMessages.noWorkspaces} />
        </Box>
      ) : null}
    </OauthConsentCard>
  );
}
