"use client";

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
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Text, Title } from "@/components/ui/typography";
import { Rows } from "@/components/ui/layout/rows";

export function GeneralSettingsView({
  workspace,
  sampleData,
}: {
  workspace: ReactNode;
  sampleData?: ReactNode;
}) {
  return (
    <Rows spacing="4u">
      <Rows tagName="header" spacing="1u">
        <Title tagName="h1" typographyRole="page-title" tone="content">
          <FormattedMessage
            id="MtaQi7PiPN"
            defaultMessage="General"
            description="Workspace general settings page heading"
          />
        </Title>
        <Text size="small" tone="subtle">
          <FormattedMessage
            id="SRSLW+EVIo"
            defaultMessage="Manage your workspace identity and general settings."
            description="General settings page description"
          />
        </Text>
      </Rows>
      {workspace}
      {sampleData}
    </Rows>
  );
}
