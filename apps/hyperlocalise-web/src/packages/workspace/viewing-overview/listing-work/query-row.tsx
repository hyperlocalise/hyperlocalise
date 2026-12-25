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

import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { RelativeTime } from "@/components/ui/relative-time";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { IssuePriorityIcon } from "@/packages/queries/tracking-queries/issue-priority-icon";

import type { OverviewBoardItem } from "../overview";
import type { OverviewLinkRenderer } from "../overview-links";
import { overviewStateMessages as stateMessages } from "../overview-state.messages";

export function OverviewQueryRow({
  issue,
  askedName,
  renderLink,
}: {
  issue: OverviewBoardItem;
  askedName?: string | null;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  const asked = askedName ? intl.formatMessage(stateMessages.askedName, { name: askedName }) : null;
  return renderLink({
    href: issue.href,
    className:
      "flex items-center gap-2.5 rounded-xl border border-border px-3 py-2.5 hover:bg-accent-muted",
    children: (
      <>
        <IssuePriorityIcon
          priority={issue.priority}
          size="sm"
          className={issue.priority === "P1" ? "bg-warning-solid text-2xs" : "text-2xs"}
        />
        <Tooltip whenTruncated>
          <TooltipTrigger
            render={
              <span className="w-24 shrink-0 truncate font-mono text-xs leading-4 text-muted-foreground tabular-nums" />
            }
          >
            {issue.identifier}
          </TooltipTrigger>
          <TooltipContent>{issue.identifier}</TooltipContent>
        </Tooltip>
        <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.25u">
          <Text lineClamp={1} size="small" weight="medium" tone="content">
            {issue.title}
          </Text>
          <Text lineClamp={1} size="xsmall" tone="subtle">
            {issue.projectName}
            {issue.locale ? (
              <>
                {" "}
                · <Language locale={issue.locale} show="name" />
              </>
            ) : null}
            {asked ? ` · ${asked}` : null}
          </Text>
        </Box>
        <span className="flex w-8 shrink-0 justify-end text-end text-xs leading-4 text-muted-foreground">
          <RelativeTime value={issue.updatedAt} format="compact" />
        </span>
      </>
    ),
  });
}
