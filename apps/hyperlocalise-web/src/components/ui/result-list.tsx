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

import { Box } from "@/components/ui/layout/box";
import { List, ListItem } from "@/components/ui/list";
import { StatusMark, type StatusKind } from "@/components/ui/status-badge";

export type ResultLine = {
  id: string;
  status: StatusKind;
  /** One sentence or count, such as "Imported 12 queries." */
  text: ReactNode;
  /** The rows behind it, such as the errors of each row, as text or a `List`. */
  detail?: ReactNode;
};

/**
 * What some work did, or will do, with one line for each thing: what was saved, what was left as it
 * was, and what went wrong. For the state of one thing, use `StatusBadge`.
 */
export function ResultList({ lines }: { lines: readonly ResultLine[] }) {
  return (
    <List aria-live="polite">
      {lines.map((line) => (
        <ListItem key={line.id}>
          <div className="flex min-w-0 items-start gap-2 text-sm">
            <span className="flex h-lh shrink-0 items-center">
              <StatusMark status={line.status} />
            </span>
            <Box minWidth="0">
              <div className="wrap-anywhere">{line.text}</div>
              {line.detail ? (
                <div className="mt-1 text-xs wrap-anywhere text-muted-foreground">
                  {line.detail}
                </div>
              ) : null}
            </Box>
          </div>
        </ListItem>
      ))}
    </List>
  );
}
