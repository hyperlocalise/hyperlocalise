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

import type { ReactElement } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP } from "@/components/ui/typography";
import {
  SignedInConnectionRow,
  type SignedInConnectionProps,
} from "@/packages/integrations/browsing-integrations/signed-in-connection-row";

import { intercomConnectionPanelMessages as messages } from "./intercom-connection-panel.messages";

/** The Help Centers of the connected workspace, or why they are not there. */
export type IntercomHelpCenters = {
  isPending: boolean;
  error: Error | null;
  data?: {
    /** The name of the region that has the workspace's data. */
    region: string | null;
    helpCenters: readonly { id: string; displayName: string }[];
  };
};

/** Connects Intercom by signing in to it, and shows which Help Centers that gives. */
export function IntercomConnectionPanel({
  details,
  automationsLink,
  ...props
}: SignedInConnectionProps & {
  details: IntercomHelpCenters;
  /** Opens the page where imports are set up. */
  automationsLink: ReactElement;
}) {
  const { isConnected, apiKeyLast4 } = props.connection;
  return (
    <SignedInConnectionRow
      {...props}
      messages={messages}
      iconMuted={!isConnected}
      action={
        <Button variant="outline" size="sm" render={automationsLink}>
          <FormattedMessage {...messages.openAutomations} />
        </Button>
      }
    >
      <Box padding="1.5u" background="canvas" border="standard" borderRadius="standard">
        <Rows spacing="1u">
          <TypographyP size="small" weight="medium" tone="content">
            <FormattedMessage {...messages.connectedStatus} />
          </TypographyP>
          {apiKeyLast4 ? (
            <TypographyP size="xsmall" tone="subtle">
              <FormattedMessage {...messages.tokenSuffix} values={{ suffix: apiKeyLast4 }} />
            </TypographyP>
          ) : null}
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.connectedDescription} />
          </TypographyP>
          {isConnected && details.isPending ? <Skeleton height={4} width={32} /> : null}
          {details.data?.region ? (
            <TypographyP size="xsmall" tone="subtle">
              <FormattedMessage
                {...messages.regionLabel}
                values={{ region: details.data.region }}
              />
            </TypographyP>
          ) : null}
          <HelpCenterList {...details} />
        </Rows>
      </Box>
    </SignedInConnectionRow>
  );
}

function HelpCenterList({ data, error }: IntercomHelpCenters) {
  if (data && data.helpCenters.length > 0) {
    return (
      <Rows spacing="0.5u">
        <TypographyP size="xsmall" weight="medium" tone="content">
          <FormattedMessage {...messages.helpCentersLabel} />
        </TypographyP>
        {data.helpCenters.map((helpCenter) => (
          <TypographyP key={helpCenter.id} size="small" tone="content">
            {helpCenter.displayName}
          </TypographyP>
        ))}
      </Rows>
    );
  }
  if (error) {
    return (
      <TypographyP size="small" tone="critical">
        {error.message}
      </TypographyP>
    );
  }
  return data ? (
    <TypographyP size="small" tone="subtle">
      <FormattedMessage {...messages.noHelpCenters} />
    </TypographyP>
  ) : null;
}
