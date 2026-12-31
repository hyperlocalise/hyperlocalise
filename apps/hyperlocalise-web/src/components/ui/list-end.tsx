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
import { CaretDownIcon } from "@phosphor-icons/react";
import { useState } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "./button";
import {
  listEndMessages as messages,
  listEndParts,
  listEndTotals,
  type ListEndThings,
} from "./list-end.messages";

/** How many rows a list adds at a time, when it has all of them already. */
export const LIST_PAGE_SIZE = 50;

/**
 * Which rows of a list that is all here to show, for a list that isn't a `ListTable`. Another
 * `resetKey`, such as a search, starts at the first rows again.
 */
export function useShownRows(total: number, resetKey = "") {
  const [limit, setLimit] = useState({ resetKey, count: LIST_PAGE_SIZE });
  const shown = Math.min(limit.resetKey === resetKey ? limit.count : LIST_PAGE_SIZE, total);
  return {
    shown,
    total,
    onShowMore:
      shown < total ? () => setLimit({ resetKey, count: shown + LIST_PAGE_SIZE }) : undefined,
  };
}

export type ListEndProps = {
  /** What the list holds. Leave it out below one group of a list, whose heading says it. */
  things?: ListEndThings;
  /** The rows that show. */
  shown: number;
  /** Every row there is, or null while nobody knows. */
  total?: number | null;
  /** Rows a press adds. The last press adds what is left. */
  step?: number;
  /** Shows the next rows. Leave it out when all of them show. */
  onShowMore?: () => void;
  /** There are more rows, which can't be shown here. */
  isCapped?: boolean;
  /** The next rows are on their way. */
  isLoadingMore?: boolean;
};

/**
 * The end of every list: how many rows show, how many there are, and one button for the next ones.
 * The rows people have read stay where they are, so nobody loses their place or their selection.
 */
export function ListEnd({
  things,
  shown,
  total = null,
  step = LIST_PAGE_SIZE,
  onShowMore,
  isCapped = false,
  isLoadingMore = false,
}: ListEndProps) {
  const isPart = isCapped || Boolean(onShowMore);
  // A total that is out of date must not say that there is less than what shows.
  const count = total !== null && (!isPart || total > shown) ? Math.max(total, shown) : null;
  const known = isPart ? count : (count ?? shown);
  if (known === 0 || (!isPart && !things)) return null;
  const summary =
    known === null
      ? messages.first
      : things
        ? (isPart ? listEndParts : listEndTotals)[things]
        : messages.part;
  return (
    <div
      data-slot="list-end"
      className="grid min-h-8 grid-cols-[1fr_auto_1fr] items-center gap-3 text-xs text-muted-foreground tabular-nums max-sm:grid-cols-[1fr_auto]"
    >
      <span role="status" className="min-w-0">
        <FormattedMessage {...summary} values={{ shown, total: known }} />
      </span>
      {onShowMore ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onShowMore}
          pending={isLoadingMore}
          pendingLabel={<FormattedMessage {...messages.loading} />}
        >
          {count === null ? (
            <FormattedMessage {...messages.showMoreUnknown} />
          ) : (
            <FormattedMessage
              {...messages.showMore}
              values={{ count: Math.min(step, count - shown) }}
            />
          )}
          <CaretDownIcon data-icon="inline-end" aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}
