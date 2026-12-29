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
import { Rows } from "@/components/ui/layout/rows";
import { useIntl } from "react-intl";

import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { RelativeTime } from "@/components/ui/relative-time";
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
  return (
    <li className="first:rounded-t-xl last:rounded-b-xl">
      {renderLink({
        href: issue.href,
        className:
          "flex items-center gap-2.5 rounded-[inherit] px-3 py-2.5 hover:bg-accent-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        children: (
          <>
            <IssuePriorityIcon priority={issue.priority} size="sm" />
            <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.25u">
              <Text lineClamp={1} size="small" weight="medium" tone="content">
                {issue.title}
              </Text>
              <Text lineClamp={1} size="xsmall" tone="subtle">
                <Text tagName="span" font="mono" size="inherit">
                  {issue.identifier}
                </Text>
                {" · "}
                {issue.projectName}
                {asked ? ` · ${asked}` : null}
              </Text>
            </Box>
            <Rows spacing="0.5u" alignX="end">
              {issue.locale ? (
                <Text tagName="span" size="small">
                  <Language locale={issue.locale} show="name" />
                </Text>
              ) : null}
              <Text tagName="span" size="xsmall" tone="subtle">
                <RelativeTime value={issue.updatedAt} />
              </Text>
            </Rows>
          </>
        ),
      })}
    </li>
  );
}
