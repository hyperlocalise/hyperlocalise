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

/** What a language's cell shows in place of its text, such as while it loads. */
export function MultilingualCellRow({ children }: { children: ReactNode }) {
  // oxlint-disable-next-line hyperlocalise/no-raw-html -- the cell is a grid, and this is its text row
  return <div className="row-start-2 self-center px-4">{children}</div>;
}
