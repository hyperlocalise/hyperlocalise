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
import { useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { taskAnswerMessages as messages } from "./task-answer.messages";

export type TaskDecline = { userId: string; name: string; reason?: string | null };

/** Who turned a task down, each with the reason they gave. */
export function TaskDeclines({ declines }: { declines: TaskDecline[] }) {
  const intl = useIntl();

  return (
    <Rows spacing="0.5u">
      {declines.map(({ userId, name, reason }) => (
        <Text key={userId} tagName="span" size="inherit">
          {reason ? intl.formatMessage(messages.declinedByWithReason, { name, reason }) : name}
        </Text>
      ))}
    </Rows>
  );
}
