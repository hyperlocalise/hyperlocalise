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
import { useIntl } from "react-intl";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { jobDetailAssigneeFieldMessages as messages } from "./job-detail-assignee-field.messages";
import { getAssigneeOverflowParts } from "./job-assignee-overflow";

export function JobAssigneeOverflowLabel({
  labels,
  emptyLabel,
}: {
  labels: readonly string[];
  emptyLabel: string;
}) {
  const intl = useIntl();
  const { firstLabel, remainingCount, fullLabel } = getAssigneeOverflowParts(labels);

  if (!firstLabel) {
    return emptyLabel;
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={<Row tagName="span" spacing="0.5u" alignY="center" width="auto" minWidth="0" />}
      >
        <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
          {firstLabel}
        </Text>
        {remainingCount > 0 ? (
          <Text tagName="span" flexSize="fixed" numeric="tabular" tone="subtle" size="inherit">
            {intl.formatMessage(messages.overflowCount, { count: remainingCount })}
          </Text>
        ) : null}
      </TooltipTrigger>
      <TooltipContent>{fullLabel}</TooltipContent>
    </Tooltip>
  );
}
