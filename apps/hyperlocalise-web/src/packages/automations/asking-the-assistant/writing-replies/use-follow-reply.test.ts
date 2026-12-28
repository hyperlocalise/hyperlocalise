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
import { expect, it } from "vite-plus/test";

import { isScrolledToBottom } from "./use-follow-reply";

it("leaves the list where it is once the person has scrolled back", () => {
  expect(isScrolledToBottom({ scrollTop: 0, scrollHeight: 800, clientHeight: 200 })).toBe(false);
  expect(isScrolledToBottom({ scrollTop: 560, scrollHeight: 800, clientHeight: 200 })).toBe(true);
});
