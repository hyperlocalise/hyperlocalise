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
import { KanbanIcon, ListIcon, TableIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";

import { jobsViewSwitchMessages as messages } from "./jobs-view-switch.messages";

export type JobsView = "row" | "kanban" | "table";

/** Switches between the list, the board and the table with the workspace's own fields. */
export function JobsViewSwitch({
  view,
  views = ["row", "kanban"],
  onViewChange,
}: {
  view: JobsView;
  /** The ones this list has, in any order. */
  views?: readonly JobsView[];
  onViewChange: (view: JobsView) => void;
}) {
  const intl = useIntl();

  return (
    <SegmentedControl
      aria-label={intl.formatMessage(messages.viewModeAriaLabel)}
      value={view}
      onValueChange={onViewChange}
    >
      <SegmentedControlItem value="row">
        <ListIcon />
        <FormattedMessage {...messages.viewModeRow} />
      </SegmentedControlItem>
      {views.includes("kanban") ? (
        <SegmentedControlItem value="kanban">
          <KanbanIcon />
          <FormattedMessage {...messages.viewModeBoard} />
        </SegmentedControlItem>
      ) : null}
      {views.includes("table") ? (
        <SegmentedControlItem value="table">
          <TableIcon />
          <FormattedMessage {...messages.viewModeTable} />
        </SegmentedControlItem>
      ) : null}
    </SegmentedControl>
  );
}
