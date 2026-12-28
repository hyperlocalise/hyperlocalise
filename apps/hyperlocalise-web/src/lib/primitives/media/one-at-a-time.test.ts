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
import { expect, it, vi } from "vite-plus/test";

import { claimPlayback } from "./one-at-a-time";

it("stops the other player, and not the one that plays again", () => {
  const first = vi.fn();
  const second = vi.fn();
  claimPlayback(first);
  claimPlayback(first);
  expect(first).not.toHaveBeenCalled();
  claimPlayback(second);
  expect(first).toHaveBeenCalledOnce();
  expect(second).not.toHaveBeenCalled();
});
