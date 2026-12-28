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
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";

import { sampleWorkspaceSectionMessages as messages } from "./sample-workspace.messages";

export function SampleWorkspaceRow({
  action,
  done,
  children,
}: {
  action: ReactNode;
  /** The `markAt()` of `useDoneMark`, shown beside the button. */
  done?: ReactNode;
  children?: ReactNode;
}) {
  const intl = useIntl();
  return (
    <SettingsSection title={intl.formatMessage(messages.title)}>
      <SettingsItem
        label={intl.formatMessage(messages.rowLabel)}
        description={intl.formatMessage(messages.rowDescription)}
      >
        {done}
        {action}
      </SettingsItem>
      {children}
    </SettingsSection>
  );
}
