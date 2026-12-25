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
import { KanbanIcon, ListIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";

import { jobsViewSwitchMessages as messages } from "./jobs-view-switch.messages";

export type JobsView = "row" | "kanban";

/** Switches between the list and the board. */
export function JobsViewSwitch({
  view,
  onViewChange,
}: {
  view: JobsView;
  onViewChange: (view: JobsView) => void;
}) {
  const intl = useIntl();

  return (
    <ButtonGroup aria-label={intl.formatMessage(messages.viewModeAriaLabel)}>
      <Button
        type="button"
        variant={view === "row" ? "default" : "outline"}
        onClick={() => onViewChange("row")}
      >
        <ListIcon />
        <FormattedMessage {...messages.viewModeRow} />
      </Button>
      <Button
        type="button"
        variant={view === "kanban" ? "default" : "outline"}
        onClick={() => onViewChange("kanban")}
      >
        <KanbanIcon />
        <FormattedMessage {...messages.viewModeBoard} />
      </Button>
    </ButtonGroup>
  );
}
