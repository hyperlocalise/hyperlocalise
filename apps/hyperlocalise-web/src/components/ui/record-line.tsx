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

import { type WithoutStyling, withoutLayoutOverrides } from "./layout/tokens";

type PartProps = WithoutStyling<React.ComponentProps<"div">>;

/**
 * One line of a dense list that becomes two on a phone: the whole name first, the facts under it,
 * and the person and time at the end. Its children are an icon, the name and a `RecordLineDetails`.
 */
function RecordLine(props: PartProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="record-line"
      className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-1 self-stretch sm:flex sm:items-center sm:gap-3"
    />
  );
}

/** What comes after the name, in this order: `RecordLineFacts`, the person, `RecordLineTime`. */
function RecordLineDetails(props: PartProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="record-line-details"
      className="contents sm:flex sm:shrink-0 sm:items-center sm:gap-3"
    />
  );
}

/** Goes under the name on a phone. On a computer each fact is a part of the line. */
function RecordLineFacts(props: PartProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="record-line-facts"
      className="col-start-2 row-start-2 flex min-w-0 items-center gap-2 text-xs text-muted-foreground *:shrink-0 last:*:shrink sm:contents sm:text-sm"
    />
  );
}

/** Goes under the person on a phone. */
function RecordLineTime(props: PartProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="record-line-time"
      className="col-start-3 row-start-2 text-center text-xs text-muted-foreground tabular-nums sm:min-w-19 sm:shrink-0 sm:text-end sm:text-sm"
    />
  );
}

export { RecordLine, RecordLineDetails, RecordLineFacts, RecordLineTime };
