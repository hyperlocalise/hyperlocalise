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
import { CaretDownIcon, type Icon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Row } from "@/components/ui/layout/row";
import { cn } from "@/lib/primitives/cn";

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
  placement,
  children,
}: {
  statusLabel: string;
  actions: readonly JobStatusAction[];
  disabled: boolean;
  /** `property` lines it up with plain text in the list of properties. */
  placement: "panel" | "property";
  /** The status as it shows: an icon and text, or a badge. */
  children: ReactNode;
}) {
  const intl = useIntl();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            aria-label={intl.formatMessage(messages.trigger, { status: statusLabel })}
            className={cn(
              "justify-between gap-2 px-2 text-sm font-normal",
              placement === "panel" ? "w-full" : "-ms-2 -my-1.5 h-auto py-1.5",
            )}
          />
        }
      >
        <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
          {children}
        </Row>
        <CaretDownIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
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
