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
      <header className="flex flex-col gap-2">
        <h1 className="text-[28px] leading-9 font-semibold text-foreground">
          <FormattedMessage
            id="MtaQi7PiPN"
            defaultMessage="General"
            description="Workspace general settings page heading"
          />
        </h1>
        <p className="text-[15px] leading-[22px] text-muted-foreground">
          <FormattedMessage
            id="SRSLW+EVIo"
            defaultMessage="Manage your workspace identity and general settings."
            description="General settings page description"
          />
        </p>
      </header>
      {workspace}
      {sampleData}
    </Rows>
  );
}
