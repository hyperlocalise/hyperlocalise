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
import Link from "next/link";
import { useId, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { CheckIcon } from "@phosphor-icons/react";

import {
  OauthConsentCard,
  OauthConsentSelectField,
} from "@/components/oauth-consent/oauth-consent-card";
import { Button } from "@/components/ui/button";

import { figmaOauthConsentMessages } from "./figma-oauth-consent.messages";

export type FigmaConsentConnectionOption = {
  connectionId: string;
  displayName: string;
  enabled: boolean;
  organizationId?: string;
  organizationName: string;
  organizationSlug: string | null;
};

const PERMISSIONS = [
  figmaOauthConsentMessages.permissionProjects,
  figmaOauthConsentMessages.permissionUpload,
  figmaOauthConsentMessages.permissionTranslations,
];

/** Connections in the current workspace first, then by workspace and connection name. */
function sortConnections(
  connections: FigmaConsentConnectionOption[],
  defaultOrganizationSlug: string | null,
) {
  return [...connections].sort((a, b) => {
    const aCurrent = a.organizationSlug === defaultOrganizationSlug ? 0 : 1;
    const bCurrent = b.organizationSlug === defaultOrganizationSlug ? 0 : 1;
    return (
      aCurrent - bCurrent ||
      a.organizationName.localeCompare(b.organizationName) ||
      a.displayName.localeCompare(b.displayName)
    );
  });
}

function PermissionList() {
  return (
    <div className="rounded-lg border border-border bg-muted/40 p-3 text-left">
      <p className="text-xs font-medium text-muted-foreground">
        <FormattedMessage {...figmaOauthConsentMessages.permissionsTitle} />
      </p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {PERMISSIONS.map((message) => (
          <li key={message.id} className="flex items-start gap-2 text-sm text-foreground">
            <CheckIcon
              aria-hidden
              weight="bold"
              className="mt-0.5 size-3.5 shrink-0 text-primary"
            />
            <FormattedMessage {...message} />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        <FormattedMessage {...figmaOauthConsentMessages.roleNote} />
      </p>
    </div>
  );
}

export function FigmaOauthConsentContent({
  hasRequest,
  connections,
  defaultOrganizationSlug,
}: {
  hasRequest: boolean;
  connections: FigmaConsentConnectionOption[];
  defaultOrganizationSlug: string | null;
}) {
  const intl = useIntl();
  const connectionFieldId = useId();
  const enabledConnections = sortConnections(
    connections.filter((connection) => connection.enabled),
    defaultOrganizationSlug,
  );
  const disabledCount = connections.length - enabledConnections.length;
  const [connectionId, setConnectionId] = useState(enabledConnections[0]?.connectionId ?? "");
  const integrationsHref = defaultOrganizationSlug
    ? `/org/${defaultOrganizationSlug}/integrations`
    : "/auth/select-organization";
  const only = enabledConnections.length === 1 ? enabledConnections[0] : undefined;
  const options = enabledConnections.map((connection) => ({
    value: connection.connectionId,
    label: intl.formatMessage(figmaOauthConsentMessages.connectionOption, {
      workspace: connection.organizationName,
      connection: connection.displayName,
    }),
  }));

  return (
    <OauthConsentCard
      partnerLogoSrc="/images/figma-logo.svg"
      partnerLogoAlt={intl.formatMessage(figmaOauthConsentMessages.figmaLogoAlt)}
      title={<FormattedMessage {...figmaOauthConsentMessages.title} />}
      description={
        hasRequest ? (
          enabledConnections.length > 0 ? (
            <FormattedMessage {...figmaOauthConsentMessages.description} />
          ) : null
        ) : (
          <FormattedMessage {...figmaOauthConsentMessages.missingRequest} />
        )
      }
    >
      {hasRequest && enabledConnections.length === 0 ? (
        <div className="mt-5 flex flex-col items-center gap-4 text-center">
          <p className="text-sm text-muted-foreground">
            {disabledCount > 0 ? (
              <FormattedMessage {...figmaOauthConsentMessages.allConnectionsOff} />
            ) : (
              <FormattedMessage {...figmaOauthConsentMessages.noConnections} />
            )}
          </p>
          <Button render={<Link href={integrationsHref} />}>
            <FormattedMessage {...figmaOauthConsentMessages.openIntegrations} />
          </Button>
        </div>
      ) : null}

      {hasRequest && enabledConnections.length > 0 ? (
        <form method="post" action="/api/oauth/figma/consent" className="mt-5 flex flex-col gap-4">
          {only ? (
            <div className="flex flex-col gap-2 text-left">
              <p className="text-sm font-medium text-foreground">
                <FormattedMessage {...figmaOauthConsentMessages.singleConnectionLabel} />
              </p>
              <input type="hidden" name="connectionId" value={only.connectionId} />
              <div className="rounded-lg border border-border bg-background px-3 py-2">
                <p className="truncate text-sm font-medium">{only.organizationName}</p>
                <p className="truncate text-xs text-muted-foreground">{only.displayName}</p>
              </div>
            </div>
          ) : (
            <label
              htmlFor={connectionFieldId}
              className="flex flex-col gap-2 text-left text-sm font-medium text-foreground"
            >
              <FormattedMessage {...figmaOauthConsentMessages.connectionLabel} />
              <OauthConsentSelectField
                fieldId={connectionFieldId}
                name="connectionId"
                value={connectionId}
                onValueChange={setConnectionId}
                options={options}
              />
            </label>
          )}

          <PermissionList />

          <div className="flex flex-wrap justify-center gap-2">
            <Button type="submit">
              <FormattedMessage {...figmaOauthConsentMessages.allow} />
            </Button>
            <Button type="submit" variant="outline" formAction="/api/oauth/figma/deny">
              <FormattedMessage {...figmaOauthConsentMessages.deny} />
            </Button>
          </div>

          {disabledCount > 0 ? (
            <p className="text-center text-xs text-muted-foreground">
              <FormattedMessage
                {...figmaOauthConsentMessages.disabledConnections}
                values={{ count: disabledCount }}
              />{" "}
              <Link href={integrationsHref} className="underline underline-offset-2">
                <FormattedMessage {...figmaOauthConsentMessages.manageConnections} />
              </Link>
            </p>
          ) : null}
        </form>
      ) : null}
    </OauthConsentCard>
  );
}
