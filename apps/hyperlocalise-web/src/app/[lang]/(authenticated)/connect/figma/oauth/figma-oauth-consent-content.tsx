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
import { CheckIcon } from "@phosphor-icons/react";

import {
  OauthConsentCard,
  OauthConsentSelectField,
} from "@/components/oauth-consent/oauth-consent-card";
import { Button } from "@/components/ui/button";
import { List } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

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

/** The current workspace first, then by name. */
function sortWorkspaces(
  workspaces: FigmaConsentWorkspaceOption[],
  defaultOrganizationId: string | null,
) {
  return [...workspaces].sort((a, b) => {
    const aCurrent = a.organizationId === defaultOrganizationId ? 0 : 1;
    const bCurrent = b.organizationId === defaultOrganizationId ? 0 : 1;
    return aCurrent - bCurrent || a.organizationName.localeCompare(b.organizationName);
  });
}

function PermissionList() {
  return (
    <Box
      display="flex"
      flexDirection="column"
      spacing="1.5u"
      borderRadius="medium"
      border="standard"
      background="faint"
      padding="1.5u"
      textAlign="start"
    >
      <Rows spacing="1u">
        <Text size="xsmall" weight="medium" tone="subtle">
          <FormattedMessage {...figmaOauthConsentMessages.permissionsTitle} />
        </Text>
        <List spacing="0.75u">
          {PERMISSIONS.map((message) => (
            <Row
              tagName="li"
              key={message.id}
              spacing="1u"
              alignY="start"
              textSize="small"
              textTone="content"
              width="auto"
            >
              <CheckIcon
                aria-hidden
                weight="bold"
                className="mt-0.5 size-3.5 shrink-0 text-primary"
              />
              <FormattedMessage {...message} />
            </Row>
          ))}
        </List>
      </Rows>
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...figmaOauthConsentMessages.roleNote} />
      </Text>
    </Box>
  );
}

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
  const workspaceFieldId = useId();
  const sortedWorkspaces = sortWorkspaces(workspaces, defaultOrganizationId);
  const [organizationId, setOrganizationId] = useState(sortedWorkspaces[0]?.organizationId ?? "");
  const only = sortedWorkspaces.length === 1 ? sortedWorkspaces[0] : undefined;
  const options = sortedWorkspaces.map((workspace) => ({
    value: workspace.organizationId,
    label: workspace.organizationName,
  }));

  return (
    <OauthConsentCard
      partnerLogoSrc="/images/figma-logo.svg"
      partnerLogoAlt={intl.formatMessage(figmaOauthConsentMessages.figmaLogoAlt)}
      title={<FormattedMessage {...figmaOauthConsentMessages.title} />}
      description={
        hasRequest ? (
          sortedWorkspaces.length > 0 ? (
            <FormattedMessage {...figmaOauthConsentMessages.description} />
          ) : null
        ) : (
          <FormattedMessage {...figmaOauthConsentMessages.missingRequest} />
        )
      }
    >
      {hasRequest && sortedWorkspaces.length === 0 ? (
        <Box tagName="p" textAlign="center" textSize="small" textTone="subtle" paddingTop="2.5u">
          <FormattedMessage {...figmaOauthConsentMessages.noWorkspaces} />
        </Box>
      ) : null}

      {hasRequest && sortedWorkspaces.length > 0 ? (
        <form method="post" action="/api/oauth/figma/consent" className="mt-5 flex flex-col gap-4">
          {only ? (
            <Rows spacing="1u" textAlign="start">
              <Text size="small" weight="medium" tone="content">
                <FormattedMessage {...figmaOauthConsentMessages.singleWorkspaceLabel} />
              </Text>
              <input type="hidden" name="organizationId" value={only.organizationId} />
              <Box
                borderRadius="medium"
                border="standard"
                background="canvas"
                paddingX="1.5u"
                paddingY="1u"
              >
                <Text lineClamp={1} size="small" weight="medium">
                  {only.organizationName}
                </Text>
              </Box>
            </Rows>
          ) : (
            <label
              htmlFor={workspaceFieldId}
              className="flex flex-col gap-2 text-start text-sm font-medium text-foreground"
            >
              <FormattedMessage {...figmaOauthConsentMessages.workspaceLabel} />
              <OauthConsentSelectField
                fieldId={workspaceFieldId}
                name="organizationId"
                value={organizationId}
                onValueChange={setOrganizationId}
                options={options}
              />
            </label>
          )}

          <PermissionList />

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
