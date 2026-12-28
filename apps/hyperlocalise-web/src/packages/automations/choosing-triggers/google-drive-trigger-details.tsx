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
import { FormattedMessage } from "react-intl";

import { Text } from "@/components/ui/typography";

import { choosingTriggersMessages as messages } from "./choosing-triggers.messages";
import { TriggerDetailRow } from "./reading-as-prose/trigger-line";

/** Whether the automation watches any files in Google Drive yet. */
export function GoogleDriveTriggerDetails({ watchesFiles }: { watchesFiles: boolean }) {
  return (
    <TriggerDetailRow>
      <Text tagName="span" size="small" wrapStyle="pretty" tone="subtle">
        <FormattedMessage
          {...(watchesFiles ? messages.googleDriveWatching : messages.googleDriveChooseFiles)}
        />
      </Text>
    </TriggerDetailRow>
  );
}
