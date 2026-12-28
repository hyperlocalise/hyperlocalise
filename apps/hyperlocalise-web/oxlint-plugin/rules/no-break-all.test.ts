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
import { describe, expect, it } from "vite-plus/test";

import { lint } from "../test/lint.ts";

describe("hyperlocalise/no-break-all", () => {
  it.each(['<a className="wrap-anywhere" />;', '<a title="Never break-allow" />;'])(
    "allows breaks where a word does not fit: %s",
    (source) => {
      expect(lint("no-break-all", source)).toEqual([]);
    },
  );

  it.each(['<a className="font-mono break-all" />;', '<a className="hyphens-auto" />;'])(
    "reports breaks inside words and added hyphens: %s",
    (source) => {
      expect(lint("no-break-all", source)).toHaveLength(1);
    },
  );
});
