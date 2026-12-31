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
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/layout/box";
import { cn } from "@/lib/primitives/cn";

import { listSizeMessages } from "./list-size.messages";

/**
 * How many strings the list has over all of its pages and, while a search or filter is on, their
 * source words. It stays in the page without a count, so that a screen reader says the next one.
 *
 * With `leavesOutStringsWhenNarrow` a narrow container shows only the words of a filtered list,
 * for a place that shows the number of strings a second time.
 */
export function ListSize({
  strings,
  words,
  leavesOutStringsWhenNarrow = false,
}: {
  strings: number | null;
  words?: number;
  leavesOutStringsWhenNarrow?: boolean;
}) {
  const stringCount = (
    <FormattedMessage {...listSizeMessages.strings} values={{ count: strings }} />
  );
  const wordCount = <FormattedMessage {...listSizeMessages.words} values={{ count: words }} />;
  return (
    <Box role="status" display="flex" flexSize="fixed">
      {strings === null ? null : (
        <Badge variant="outline" font="mono" numeric="tabular">
          {words === undefined ? (
            stringCount
          ) : (
            <>
              {/* Box hides by the window's width, and the list can be narrow in a wide window. */}
              {/* oxlint-disable-next-line hyperlocalise/no-raw-html */}
              <span className={cn(leavesOutStringsWhenNarrow && "@max-lg:hidden")}>
                <FormattedMessage
                  {...listSizeMessages.stringsAndWords}
                  values={{ strings: stringCount, words: wordCount }}
                />
              </span>
              {leavesOutStringsWhenNarrow ? (
                // oxlint-disable-next-line hyperlocalise/no-raw-html
                <span className="@lg:hidden">{wordCount}</span>
              ) : null}
            </>
          )}
        </Badge>
      )}
    </Box>
  );
}
