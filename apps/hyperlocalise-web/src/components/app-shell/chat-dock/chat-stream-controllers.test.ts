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
import { describe, expect, it, vi } from "vite-plus/test";

import { disposeChatStreamController, getChatStreamController } from "./chat-stream-controllers";
import { ChatDockStore } from "./store/chat-dock-store";

describe("getChatStreamController", () => {
  it("replaces a cached controller when a different store is passed", () => {
    const firstStore = new ChatDockStore();
    const secondStore = new ChatDockStore();
    const slug = `store-identity-${Date.now()}`;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const first = getChatStreamController(slug, firstStore);
    expect(getChatStreamController(slug, firstStore)).toBe(first);

    const second = getChatStreamController(slug, secondStore);
    expect(second).not.toBe(first);
    expect(second.isBoundToStore(secondStore)).toBe(true);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("replacing controller bound to a different ChatDockStore"),
    );

    disposeChatStreamController(slug);
    warn.mockRestore();
  });
});
