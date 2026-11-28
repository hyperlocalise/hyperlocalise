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

import { isCurrentStoryblokPushSpace } from "./storyblok-sync-space";

describe("isCurrentStoryblokPushSpace", () => {
  it("keeps rows imported from the connection's current space", () => {
    expect(isCurrentStoryblokPushSpace("123", "123")).toBe(true);
  });

  it("rejects rows left behind after the connection moves to another space", () => {
    // Story ids are per-space. Space B's language map must not be written onto
    // Space A's leftover stories (or colliding numeric ids in A).
    expect(isCurrentStoryblokPushSpace("123", "456")).toBe(false);
  });
});
