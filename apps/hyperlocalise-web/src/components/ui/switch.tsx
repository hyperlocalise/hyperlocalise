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
import type * as React from "react";
import * as SDK from "@ui-sdk/react/switch";
import { FormattedMessage } from "react-intl";

import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";

import { StatusBadge } from "./status-badge";
import { switchMessages as messages } from "./switch.messages";
import { useViewOnly } from "./view-only-fields";
import { VisuallyHidden } from "./visually-hidden";

/**
 * Turns one setting on or off at once. If the change waits for a Save button, use `Checkbox`. The
 * thumb slides for the pointer and jumps for the keyboard, which is when the focus ring shows.
 */
function Switch({
  size = "default",
  ...props
}: WithoutStyling<React.ComponentProps<typeof SDK.Switch>> & {
  size?: "sm" | "default";
}) {
  const viewOnly = useViewOnly();
  if (viewOnly) {
    return (
      <span id={props.id} className="inline-flex shrink-0">
        {props["aria-label"] ? (
          <>
            <VisuallyHidden>{props["aria-label"]}</VisuallyHidden>{" "}
          </>
        ) : null}
        <SwitchValue checked={props.checked ?? props.defaultChecked ?? false} />
      </span>
    );
  }
  return (
    <SDK.Switch
      {...withoutLayoutOverrides(props)}
      data-slot="switch"
      data-size={size}
      className="peer group/switch touch-area relative inline-flex shrink-0 items-center rounded-full border border-transparent transition-colors duration-feedback outline-none focus-visible:transition-none after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 data-[size=default]:h-[18.4px] data-[size=default]:w-[32px] data-[size=sm]:h-[14px] data-[size=sm]:w-[24px] dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 data-checked:bg-primary-solid data-unchecked:bg-gray-alpha-500 data-disabled:cursor-not-allowed data-disabled:opacity-50 data-readonly:cursor-not-allowed data-readonly:opacity-50"
    >
      <SDK.SwitchThumb
        data-slot="switch-thumb"
        className="pointer-events-none block rounded-full bg-background ring-0 transition-[translate] duration-feedback ease-out-quint group-focus-visible/switch:transition-none motion-reduce:transition-none group-data-[size=default]/switch:size-4 group-data-[size=sm]/switch:size-3 group-data-[size=default]/switch:data-checked:translate-x-[calc(100%-2px)] rtl:group-data-[size=default]/switch:data-checked:-translate-x-[calc(100%-2px)] group-data-[size=sm]/switch:data-checked:translate-x-[calc(100%-2px)] rtl:group-data-[size=sm]/switch:data-checked:-translate-x-[calc(100%-2px)] dark:data-checked:bg-primary-foreground group-data-[size=default]/switch:data-unchecked:translate-x-0 rtl:group-data-[size=default]/switch:data-unchecked:-translate-x-0 group-data-[size=sm]/switch:data-unchecked:translate-x-0 rtl:group-data-[size=sm]/switch:data-unchecked:-translate-x-0 dark:data-unchecked:bg-foreground"
      />
    </SDK.Switch>
  );
}

/** What a switch says to people who can't change it: "On" or "Off", with a colored circle. */
function SwitchValue({ checked }: { checked: boolean }) {
  return (
    <StatusBadge status={checked ? "done" : "stopped"}>
      <FormattedMessage {...(checked ? messages.on : messages.off)} />
    </StatusBadge>
  );
}

export { Switch, SwitchValue };
