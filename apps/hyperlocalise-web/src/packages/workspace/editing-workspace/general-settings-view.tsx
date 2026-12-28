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
import { PageHeader } from "@/components/ui/page-header";
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";

export function GeneralSettingsView({
  workspace,
  ai,
  sampleData,
}: {
  workspace: ReactNode;
  ai?: ReactNode;
  sampleData?: ReactNode;
}) {
  return (
    <Rows spacing="4u">
      <PageHeader
        titleVisibility="visible"
        title={
          <FormattedMessage
            id="MtaQi7PiPN"
            defaultMessage="General"
            description="Workspace general settings page heading"
          />
        }
        description={
          <FormattedMessage
            id="SRSLW+EVIo"
            defaultMessage="Manage your workspace identity and general settings."
            description="General settings page description"
          />
        }
      />
      {workspace}
      {ai}
      {sampleData}
    </Rows>
  );
}
