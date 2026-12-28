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

import { FormattedMessage, useIntl } from "react-intl";

import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { StatusDot } from "@/components/ui/status-dot";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";

import { inboxBellMessages as messages } from "./inbox-bell.messages";

export type InboxView = "needsYou" | "other";

/** The pills above the Inbox list, on the page and under the bell. */
export function InboxViewSwitch({
  view,
  needsYouCount,
  otherUnread,
  shortcutKeys,
  onViewChange,
}: {
  view: InboxView;
  needsYouCount: number;
  otherUnread: boolean;
  /** Shown in the tooltips. Whoever passes them also runs them. */
  shortcutKeys?: Record<InboxView, string>;
  onViewChange: (view: InboxView) => void;
}) {
  const intl = useIntl();
  return (
    <SegmentedControl<InboxView>
      aria-label={intl.formatMessage(messages.views)}
      variant="pill"
      size="compact"
      value={view}
      onValueChange={onViewChange}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <SegmentedControlItem value="needsYou">
              <FormattedMessage {...messages.needsYou} />
              {needsYouCount > 0 ? (
                <Text tagName="span" size="inherit" tone="subtle" numeric="tabular">
                  {intl.formatNumber(needsYouCount)}
                </Text>
              ) : null}
            </SegmentedControlItem>
          }
        />
        <TooltipContent>
          <FormattedMessage {...messages.needsYouHint} />
          {shortcutKeys ? <Shortcut keys={shortcutKeys.needsYou} /> : null}
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <SegmentedControlItem value="other">
              <FormattedMessage {...messages.other} />
              {otherUnread ? (
                <StatusDot
                  tone="primary"
                  size="small"
                  label={intl.formatMessage(messages.otherUnread)}
                />
              ) : null}
            </SegmentedControlItem>
          }
        />
        <TooltipContent>
          <FormattedMessage {...messages.otherHint} />
          {shortcutKeys ? <Shortcut keys={shortcutKeys.other} /> : null}
        </TooltipContent>
      </Tooltip>
    </SegmentedControl>
  );
}
