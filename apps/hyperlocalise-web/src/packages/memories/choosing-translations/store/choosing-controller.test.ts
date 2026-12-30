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

import { KEEP_ALL, type DifferingText } from "../differing-texts";
import { checkoutText, openText, saveText } from "../differing-texts.fixture";
import { ChoosingController, type ChoosingPorts } from "./choosing-controller";
import { ChoosingStore } from "./choosing-store";

const TEXTS = [openText, saveText, checkoutText];
const AT = "2026-12-30T01:00:00.123456Z";

function setUp(ports: Partial<ChoosingPorts> = {}) {
  const calls: unknown[] = [];
  const store = new ChoosingStore();
  store.start();
  const controller = new ChoosingController(store, {
    onDecide: vi.fn(async (decision) => {
      calls.push(["decide", decision]);
      return { archived: 1, archivedAt: decision.keepEntryId ? AT : null };
    }),
    onUndo: vi.fn(async (decision) => {
      calls.push(["undo", decision]);
      const text = TEXTS.find(({ id }) => id === decision.id);
      return text ? { ...text, revision: `${text.id}-2` } : null;
    }),
    onArchiveDrafts: vi.fn(async () => ({ archived: 2, archivedAt: AT })),
    onReload: vi.fn(async () => {}),
    onFailed: vi.fn(),
    ...ports,
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  const current = () => store.current(TEXTS)?.id;
  return { calls, store, controller, settle, current };
}

describe("choosing translations", () => {
  it("goes on with the next open text, and asks again after an undo", async () => {
    const { calls, store, controller, settle, current } = setUp();
    controller.decide(TEXTS, "open-2", false);
    expect(current()).toBe("save");
    controller.undo(false);
    expect(current()).toBe("open");
    await settle();
    expect(calls).toEqual([
      ["decide", { id: "open", revision: "open-1", keepEntryId: "open-2" }],
      ["undo", { id: "open", archivedAt: AT }],
    ]);
    expect(store.steps).toEqual([]);
  });

  it("takes the old choice back before it saves another one", async () => {
    const { calls, store, controller, settle } = setUp();
    controller.decide(TEXTS, KEEP_ALL, false);
    store.open("open", true);
    controller.decide(TEXTS, "open-1", true);
    await settle();
    expect(calls).toEqual([
      ["decide", { id: "open", revision: "open-1", keepEntryId: null }],
      ["undo", { id: "open", archivedAt: null }],
      ["decide", { id: "open", revision: "open-2", keepEntryId: "open-1" }],
    ]);
    expect(store.steps).toEqual([{ kind: "text", id: "open" }]);
  });

  it("asks about the text again when its choice was not saved", async () => {
    const onFailed = vi.fn();
    const { store, controller, settle, current } = setUp({
      onFailed,
      onDecide: () => Promise.reject(new Error("offline")),
    });
    controller.decide(TEXTS, "open-1", false);
    await settle();
    expect(onFailed).toHaveBeenCalledWith("decide", new Error("offline"), openText);
    expect(current()).toBe("open");
    expect(store.decidedCount).toBe(0);
  });

  it("keeps the choice when its undo was not saved", async () => {
    const { store, controller, settle } = setUp({
      onUndo: () => Promise.reject(new Error("offline")),
    });
    controller.decide(TEXTS, "open-1", false);
    controller.undo(false);
    await settle();
    expect(store.choiceFor("open")).toBe("open-1");
    expect(store.steps).toEqual([{ kind: "text", id: "open" }]);
  });

  it("archives the drafts, and brings them back with the offer", async () => {
    const onUndo = vi.fn(async (): Promise<DifferingText | null> => null);
    const { store, controller, settle } = setUp({ onUndo });
    store.reset();
    controller.archiveDrafts();
    expect(store.isMovingDrafts).toBe(true);
    await settle();
    expect(store).toMatchObject({ started: true, archivedDrafts: 2, isMovingDrafts: false });
    controller.undo(false);
    await settle();
    expect(onUndo).toHaveBeenCalledWith({ archivedAt: AT });
    expect(store).toMatchObject({ started: false, archivedDrafts: 0, isMovingDrafts: false });
  });
});
