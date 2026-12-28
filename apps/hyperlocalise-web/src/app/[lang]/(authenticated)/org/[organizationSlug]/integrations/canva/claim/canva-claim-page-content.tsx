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

import { FormattedMessage } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text, Title } from "@/components/ui/typography";
import { canvaConnectionPanelMessages } from "@/packages/integrations/connecting-design-tools/canva-connection-panel.messages";

import { WorkspaceCanvaConnectionPanel } from "../../_components/workspace-canva-connection-panel";

export function CanvaClaimPageContent({
  organizationSlug,
  claimId,
  userIsAdmin,
}: {
  organizationSlug: string;
  claimId: string | null;
  userIsAdmin: boolean;
}) {
  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="article"
      display="flex"
      flexDirection="column"
      spacing="3u"
      paddingX="2u"
      paddingY="4u"
    >
      <Rows spacing="0.5u">
        <Title tagName="h1" typographyRole="page-title">
          <FormattedMessage {...canvaConnectionPanelMessages.claimPageTitle} />
        </Title>
        <Text size="small" tone="subtle">
          {claimId ? (
            <FormattedMessage {...canvaConnectionPanelMessages.claimPageDescription} />
          ) : (
            <FormattedMessage {...canvaConnectionPanelMessages.claimMissing} />
          )}
        </Text>
      </Rows>
      <WorkspaceCanvaConnectionPanel
        organizationSlug={organizationSlug}
        disabled={!userIsAdmin}
        claimId={claimId}
      />
    </Box>
  );
}
