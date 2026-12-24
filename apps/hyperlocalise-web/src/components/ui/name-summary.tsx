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
import { useIntl } from "react-intl";

const SHOWN = 2;

/**
 * The first names of a list and how many more there are, on one line. The names are cut when there
 * is no room, and the count never is.
 */
export function NameSummary({ names }: { names: readonly string[] }) {
  const intl = useIntl();
  const more = names.length - SHOWN;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="min-w-0 truncate">
        {intl.formatList(names.slice(0, SHOWN), { type: "unit" })}
      </span>
      {more > 0 ? (
        <span className="shrink-0 text-muted-foreground tabular-nums">
          {intl.formatNumber(more, { signDisplay: "always" })}
        </span>
      ) : null}
    </span>
  );
}
