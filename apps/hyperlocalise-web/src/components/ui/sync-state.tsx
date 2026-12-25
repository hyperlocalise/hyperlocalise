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

import { StatusBadge, type StatusKind } from "./status-badge";
import { Text } from "./typography";

export type SyncStateProps = {
  status: StatusKind;
  /** What happened, with the cause when it is known, such as "Synced" or "Sign-in expired". */
  children: ReactNode;
  /** When content last came in, or how far a running sync is. Leave it out when nobody knows. */
  detail?: ReactNode;
  /** `stacked` is for lists. `inline` puts both on one line, for the header of a page. */
  layout?: "stacked" | "inline";
};

/**
 * How a sync, or the account it runs with, is doing: the circle and word of `StatusBadge`, then a
 * quiet line that says how old the content is. A failure keeps the time of the last sync that
 * worked, so people can tell what they are looking at.
 */
export function SyncState({ status, children, detail, layout = "stacked" }: SyncStateProps) {
  const isInline = layout === "inline";
  return (
    <span
      data-slot="sync-state"
      className={
        isInline
          ? "inline-flex max-w-full min-w-0 flex-wrap items-center gap-x-1.5"
          : "flex min-w-0 flex-col items-start"
      }
    >
      <StatusBadge status={status} maxWidth="full">
        {children}
      </StatusBadge>
      {detail ? (
        <Text tagName="span" size="xsmall" tone="subtle">
          {isInline ? <span aria-hidden>· </span> : null}
          {detail}
        </Text>
      ) : null}
    </span>
  );
}
