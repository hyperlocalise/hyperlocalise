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
import type { AiDisabledBy } from "@/lib/ai/ai-policy";

import { aiSwitchMessages as messages } from "@/packages/ai/switching-ai/ai-switch.messages";

const NOTICES = {
  workspace: messages.noticeWorkspace,
  team: messages.noticeTeam,
  project: messages.noticeProject,
} as const satisfies Record<AiDisabledBy, unknown>;

/** Says why there is no AI here, where people would otherwise look for a missing box. */
export function AiSwitchedOffNotice({ disabledBy }: { disabledBy: AiDisabledBy }) {
  return (
    <Text size="small" tone="subtle">
      <FormattedMessage {...NOTICES[disabledBy]} />
    </Text>
  );
}
