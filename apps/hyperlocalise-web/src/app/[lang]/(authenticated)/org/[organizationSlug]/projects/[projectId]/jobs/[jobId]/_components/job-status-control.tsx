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
import type { Icon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PropertyPill } from "@/components/ui/property-menu";

import { jobStatusControlMessages as messages } from "./job-status-control.messages";

export type JobStatusAction = {
  id: string;
  icon: Icon;
  label: ReactNode;
  destructive?: boolean;
  onSelect: () => void;
};

/**
 * A job's status, and what the person may do to change it. A job moves on through its own work, so
 * the menu names those actions, not every status there is.
 */
export function JobStatusControl({
  statusLabel,
  actions,
  disabled,
  icon,
}: {
  statusLabel: string;
  actions: readonly JobStatusAction[];
  disabled: boolean;
  icon: ReactNode;
}) {
  const intl = useIntl();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <PropertyPill
            icon={icon}
            disabled={disabled}
            aria-label={intl.formatMessage(messages.trigger, { status: statusLabel })}
          />
        }
      >
        {statusLabel}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {actions.map(({ id, icon: ActionIcon, label, destructive, onSelect }) => (
          <DropdownMenuItem
            key={id}
            variant={destructive ? "destructive" : "default"}
            onClick={onSelect}
          >
            <ActionIcon />
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
