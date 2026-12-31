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
import * as SDK from "@ui-sdk/react/time-input";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import type { FieldControlSize } from "./control-size";
import { inputVariants } from "./input";
import { useViewOnly, ViewOnlyValue } from "./view-only-fields";

/**
 * A time of day, typed one part at a time, with AM and PM where the viewer's language uses them.
 * Put it in a `Field`, or give it an `aria-label`.
 */
export function TimeInput({
  value,
  onValueChange,
  size = "default",
  ...props
}: {
  /** Hours and minutes on a 24-hour clock, such as "14:30". Empty until every part is filled. */
  value: string;
  onValueChange: (value: string) => void;
  size?: FieldControlSize;
  min?: string;
  max?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  "aria-label"?: string;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  if (viewOnly) {
    return (
      <ViewOnlyValue id={props.id} label={props["aria-label"]}>
        {value
          ? // oxlint-disable-next-line hyperlocalise/one-date-look -- A time of day with no date.
            intl.formatTime(`2000-01-01T${value}:00Z`, { timeStyle: "short", timeZone: "UTC" })
          : null}
      </ViewOnlyValue>
    );
  }
  return (
    <SDK.TimeInput
      locale={intl.locale}
      value={value || null}
      onValueChange={(next) => onValueChange(next ?? "")}
      // Digits and separators keep their order in right-to-left languages.
      dir="ltr"
      className={cn(
        inputVariants({ size }),
        "flex items-center tabular-nums focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20 data-disabled:pointer-events-none data-disabled:opacity-50 data-invalid:border-destructive rtl:justify-end",
      )}
      {...props}
    >
      {({ segments }) =>
        segments.map((segment) => (
          <SDK.TimeInputSegment
            key={segment.key}
            segment={segment}
            className="w-[2ch] pointer-coarse:h-8 rounded-sm bg-transparent text-center caret-transparent outline-none focus:bg-accent focus:text-accent-foreground data-empty:text-muted-foreground data-[type=dayPeriod]:w-[3ch] data-[type=literal]:w-auto data-[type=literal]:whitespace-pre data-[type=literal]:text-muted-foreground"
          />
        ))
      }
    </SDK.TimeInput>
  );
}
