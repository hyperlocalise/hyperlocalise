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

import { ContentEditorImageGenerationStore } from "@/packages/content-editor/translating-images/image-generation-store";

describe("ContentEditorImageGenerationStore", () => {
  it("tracks a running attempt per image and locale until it finishes", () => {
    const store = new ContentEditorImageGenerationStore();
    const german = store.start("hero", "de")!;
    store.start("hero", "fr");

    expect(store.get("hero", "de")).toMatchObject({
      segmentId: "hero",
      locale: "de",
      status: "running",
      startedAt: expect.any(Number),
    });
    expect(store.runningCount).toBe(2);

    store.finish(german);
    expect(store.get("hero", "de")).toBeUndefined();
    expect(store.runningCount).toBe(1);
  });

  it("refuses a second attempt while one runs, and allows it after a failure", () => {
    const store = new ContentEditorImageGenerationStore();
    const first = store.start("hero", "de")!;
    expect(store.start("hero", "de")).toBeNull();

    store.fail(first, { aiCreditExhausted: true });
    expect(store.get("hero", "de")).toMatchObject({ status: "failed", aiCreditExhausted: true });
    expect(store.runningCount).toBe(0);

    expect(store.start("hero", "de")).toMatchObject({
      status: "running",
      aiCreditExhausted: false,
    });
  });

  it("ignores an attempt that was cleared or replaced", () => {
    const store = new ContentEditorImageGenerationStore();
    const old = store.start("hero", "de")!;
    store.resetForFileScope();
    expect(store.get("hero", "de")).toBeUndefined();

    const current = store.start("hero", "de");
    store.finish(old);
    store.fail(old, { aiCreditExhausted: false });
    expect(store.get("hero", "de")).toBe(current);
    expect(current?.status).toBe("running");
  });
});
