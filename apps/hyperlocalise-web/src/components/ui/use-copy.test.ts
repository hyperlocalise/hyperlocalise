// @vitest-environment happy-dom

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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { copyWhenReady } from "./use-copy";

const write = vi.fn<(items: { data: Record<string, Promise<Blob>> }[]) => Promise<void>>();
const writeText = vi.fn<(text: string) => Promise<void>>();

/** Keeps what it is given, as the browser does until the text is there. */
class FakeClipboardItem {
  constructor(readonly data: Record<string, Promise<Blob>>) {}
}

beforeEach(() => {
  write.mockReset().mockImplementation(async ([item]) => {
    await item!.data["text/plain"];
  });
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { write, writeText },
  });
  vi.stubGlobal("ClipboardItem", FakeClipboardItem);
});

afterEach(() => {
  Reflect.deleteProperty(navigator, "clipboard");
  vi.unstubAllGlobals();
});

describe("copyWhenReady", () => {
  it("starts the copy before the text is there, so the browser still sees the click", async () => {
    let finish = (_text: string) => {};
    const copied = copyWhenReady(new Promise<string>((resolve) => (finish = resolve)));
    expect(write).toHaveBeenCalledOnce();

    finish("Bonjour");
    expect(await copied).toBe(true);
    const blob = await write.mock.calls[0]![0][0]!.data["text/plain"]!;
    expect(await blob.text()).toBe("Bonjour");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies the plain way when the browser takes no text that is still coming", async () => {
    write.mockRejectedValue(new TypeError("not a Blob"));
    expect(await copyWhenReady(Promise.resolve("Bonjour"))).toBe(true);
    expect(writeText).toHaveBeenCalledExactlyOnceWith("Bonjour");
  });

  it("copies the plain way in a browser without ClipboardItem", async () => {
    vi.stubGlobal("ClipboardItem", undefined);
    expect(await copyWhenReady(Promise.resolve("Bonjour"))).toBe(true);
    expect(writeText).toHaveBeenCalledExactlyOnceWith("Bonjour");
  });

  it("says so when the browser refuses", async () => {
    write.mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    writeText.mockRejectedValue(new DOMException("denied", "NotAllowedError"));
    expect(await copyWhenReady(Promise.resolve("Bonjour"))).toBe(false);
  });

  it("fails with the reason when there is no text, and copies nothing", async () => {
    await expect(copyWhenReady(Promise.reject(new Error("offline")))).rejects.toThrow("offline");
    expect(writeText).not.toHaveBeenCalled();
  });
});
