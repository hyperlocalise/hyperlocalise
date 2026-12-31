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
import { useExternalTmsEnabled } from "@/components/app-shell/store/app-shell-store-context";
import { useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useTmsUserConnectCta } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_hooks/use-tms-user-connect-cta";
import { TmsUserConnectButton } from "@/components/app-shell/tms-user-connect-button";
import { formatTmsUserConnectProviderLabel } from "@/lib/providers/credentials/tms-user-connection-shared";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { tmsUserConnectionPromptMessages } from "./tms-user-connection-prompt.messages";

export function TmsUserConnectionErrorPanel({
  organizationSlug,
  resource,
  error,
  className,
}: {
  organizationSlug: string;
  resource: "projects" | "jobs" | "files";
  error: unknown;
  className?: string;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const enabled = useExternalTmsEnabled();
  const query = useTmsUserConnectCta(organizationSlug, { enabled });
  const resolved = enabled ? query.data : undefined;

  const heading =
    resolved?.showConnectCta === true
      ? intl.formatMessage(tmsUserConnectionPromptMessages.connectionRequired, {
          provider:
            resolved.providerDisplayName ??
            formatTmsUserConnectProviderLabel(resolved.providerKind),
          resource,
        })
      : intl.formatMessage(tmsUserConnectionPromptMessages.loadFailed);

  return (
    <div className={className}>
      <Text size="small" weight="medium" tone="critical">
        {heading}
      </Text>
      {error instanceof Error ? (
        <Box tagName="p" textSize="xsmall" textTone="subtle" paddingTop="0.5u">
          {error.message}
        </Box>
      ) : null}
      {resolved?.showConnectCta ? (
        <Box paddingTop="2u">
          <Rows spacing="1u">
            <TmsUserConnectButton
              organizationSlug={organizationSlug}
              providerKind={resolved.providerKind}
              providerDisplayName={resolved.providerDisplayName}
              connectMethod={resolved.connectMethod}
              failure={failure}
            />
            {failure.notice}
          </Rows>
        </Box>
      ) : null}
    </div>
  );
}
