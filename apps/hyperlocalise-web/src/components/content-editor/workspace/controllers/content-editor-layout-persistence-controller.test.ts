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
// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorLayoutStore } from "@/packages/content-editor/arranging-panels/layout-store";
import { createContentEditorLayoutPreset } from "@/packages/content-editor/arranging-panels/starting-layouts";
import {
  collectLayoutViewIds,
  createDefaultContentEditorLayout,
  hideContentEditorLayoutView,
  moveContentEditorLayoutViewToSlot,
  normalizeContentEditorLayout,
  type ContentEditorLayoutModel,
} from "@/packages/content-editor/arranging-panels/layout-model";
import {
  CONTENT_EDITOR_LEGACY_LAYOUT_STORAGE_KEYS,
  ContentEditorLayoutPersistenceController,
  type ContentEditorLayoutServer,
  type ContentEditorSavedLayout,
} from "./content-editor-layout-persistence-controller";

const LAYOUT_KEY = "content-editor-layout:v1:strings";
const HIDDEN_KEY = "content-editor-layout-hidden:v1:strings";
const UPDATED_AT_KEY = "content-editor-layout-updated-at:v1:strings";

const userChange = (reason: string) => ({ reason, isUserInteraction: true });

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
  };
}

function fakeServer(remote: ContentEditorSavedLayout | null = null) {
  const saves: { model: ContentEditorLayoutModel; hiddenViews: readonly string[] }[] = [];
  const loads: string[] = [];
  const server: ContentEditorLayoutServer = {
    load: vi.fn(async function (this: void, family: string) {
      loads.push(family);
      return remote;
    }),
    save: vi.fn(async (_family, layout) => {
      saves.push(layout);
      return { model: layout.model, hiddenViews: [...layout.hiddenViews], updatedAt: SERVER_TIME };
    }),
  };
  return { server, saves, loads };
}

const SERVER_TIME = "2026-12-10T05:00:00.000Z";
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A store that reads the same storage the controller writes, like the browser. */
function setup(storage: ReturnType<typeof memoryStorage>) {
  const read = (key: string) => {
    const raw = storage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  };
  const layout = new ContentEditorLayoutStore({
    readSavedLayout: () => read(LAYOUT_KEY),
    readHiddenViews: () => read(HIDDEN_KEY),
  });
  const controller = new ContentEditorLayoutPersistenceController(
    { layout },
    { storage, debounceMs: 0 },
  );
  return { layout, controller };
}

/** A storage that can also list and remove keys, like `localStorage`. */
function listableStorage(initial: Record<string, string> = {}) {
  const storage = memoryStorage(initial);
  return {
    ...storage,
    removeItem: (key: string) => {
      storage.items.delete(key);
    },
    key: (index: number) => [...storage.items.keys()][index] ?? null,
    get length() {
      return storage.items.size;
    },
  };
}

describe("ContentEditorLayoutPersistenceController leaving the page", () => {
  it("writes a change still waiting for its save when the page is hidden", () => {
    const storage = memoryStorage();
    const read = (key: string) => {
      const raw = storage.getItem(key);
      return raw ? (JSON.parse(raw) as unknown) : null;
    };
    const layout = new ContentEditorLayoutStore({
      readSavedLayout: () => read(LAYOUT_KEY),
      readHiddenViews: () => read(HIDDEN_KEY),
    });
    // A save far in the future: only leaving the page writes it.
    const controller = new ContentEditorLayoutPersistenceController(
      { layout },
      { storage, debounceMs: 60_000 },
    );
    controller.start();
    layout.openFamily("strings");
    const moved = hideContentEditorLayoutView(layout.model!, "qa");
    layout.handleModelChanged(moved, userChange("close"));
    expect(storage.items.get(LAYOUT_KEY)).toBeUndefined();

    window.dispatchEvent(new Event("pagehide"));
    expect(JSON.parse(storage.items.get(LAYOUT_KEY)!)).toEqual(moved);
    expect(JSON.parse(storage.items.get(HIDDEN_KEY)!)).toContain("qa");

    // Once stopped, leaving the page writes nothing more.
    controller.dispose();
    storage.items.clear();
    window.dispatchEvent(new Event("pagehide"));
    expect(storage.items.size).toBe(0);
  });
});

describe("ContentEditorLayoutPersistenceController with a file panels don't apply to", () => {
  it("saves an area tucked away for the open file as it was left", () => {
    const storage = memoryStorage();
    const arranged = moveContentEditorLayoutViewToSlot(
      createContentEditorLayoutPreset("visual", "visual"),
      "glossary",
      "bottom",
    );
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => arranged });
    const controller = new ContentEditorLayoutPersistenceController(
      { layout },
      { storage, debounceMs: 60_000 },
    );
    controller.start();
    layout.openFamily("visual");
    const opened = layout.model!;
    layout.setUnavailableViews(["glossary", "unicode"]);
    layout.handleModelChanged(layout.pendingModel!, {
      reason: "set-model",
      isUserInteraction: false,
    });
    controller.flush();

    expect(JSON.parse(storage.items.get("content-editor-layout:v1:visual")!)).toEqual(opened);
    expect(layout.model).not.toEqual(opened);
    controller.dispose();
  });
});

describe("ContentEditorLayoutPersistenceController legacy keys", () => {
  it("removes the keys of the old view modes, personas and fixed panels when it starts", () => {
    const legacy = Object.fromEntries(
      CONTENT_EDITOR_LEGACY_LAYOUT_STORAGE_KEYS.map((key) => [key, "true"]),
    );
    const storage = listableStorage({
      ...legacy,
      "content-editor-workspace-persona:v1:text": "reviewer",
      "content-editor-workspace-persona:v1:image": "designer",
      [LAYOUT_KEY]: JSON.stringify(createDefaultContentEditorLayout("strings")),
    });
    const layout = new ContentEditorLayoutStore({ readSavedLayout: () => null });
    const controller = new ContentEditorLayoutPersistenceController(
      { layout },
      { storage, debounceMs: 0 },
    );

    controller.start();

    expect([...storage.items.keys()]).toEqual([LAYOUT_KEY]);
    controller.dispose();
  });

  it("starts when storage can't remove keys", () => {
    const storage = memoryStorage({
      [CONTENT_EDITOR_LEGACY_LAYOUT_STORAGE_KEYS[0]]: "comfortable",
    });
    const { controller } = setup(storage);

    expect(() => controller.start()).not.toThrow();
    controller.dispose();
  });
});

describe("ContentEditorLayoutPersistenceController with the account", () => {
  it("replaces this browser's layout with a newer one from the account", async () => {
    const grid = createContentEditorLayoutPreset("review", "strings");
    const storage = memoryStorage({
      [LAYOUT_KEY]: JSON.stringify(createDefaultContentEditorLayout("strings")),
      [UPDATED_AT_KEY]: "2026-12-01T00:00:00.000Z",
    });
    const { server, saves, loads } = fakeServer({
      model: grid,
      hiddenViews: [],
      updatedAt: SERVER_TIME,
    });
    const { layout, controller } = setup(storage);
    controller.configure({ server });
    controller.start();
    layout.openFamily("strings");
    await settle();

    expect(loads).toEqual(["strings"]);
    expect(layout.model).toEqual(normalizeContentEditorLayout(grid, "strings"));
    expect(JSON.parse(storage.items.get(LAYOUT_KEY)!)).toEqual(grid);
    expect(storage.items.get(UPDATED_AT_KEY)).toBe(SERVER_TIME);
    expect(saves).toEqual([]);
    controller.dispose();
  });

  it("sends this browser's layout when it's newer, or the account has none", async () => {
    const saved = hideContentEditorLayoutView(createDefaultContentEditorLayout("strings"), "qa");
    for (const remote of [
      {
        model: createDefaultContentEditorLayout("strings"),
        hiddenViews: [],
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
      null,
    ]) {
      // Layouts saved before the account had them carry no time; they're sent too.
      const storage = memoryStorage({
        [LAYOUT_KEY]: JSON.stringify(saved),
        [HIDDEN_KEY]: JSON.stringify(["qa"]),
        ...(remote ? { [UPDATED_AT_KEY]: "2026-12-05T00:00:00.000Z" } : {}),
      });
      const { server, saves } = fakeServer(remote);
      const { layout, controller } = setup(storage);
      controller.configure({ server });
      controller.start();
      layout.openFamily("strings");
      await settle();

      expect(saves).toEqual([{ model: saved, hiddenViews: ["qa"] }]);
      expect(layout.model).toEqual(
        normalizeContentEditorLayout(saved, "strings", { hiddenViews: ["qa"] }),
      );
      controller.dispose();
    }
  });

  it("falls back to the default layout when the account's copy isn't usable", async () => {
    const storage = memoryStorage();
    const { server } = fakeServer({
      model: { nonsense: true },
      hiddenViews: "qa",
      updatedAt: SERVER_TIME,
    });
    const { layout, controller } = setup(storage);
    controller.configure({ server });
    controller.start();
    layout.openFamily("strings");
    await settle();

    expect(layout.model).toEqual(createDefaultContentEditorLayout("strings"));
    controller.dispose();
  });

  it("saves someone's own changes to the account, and takes the server's time", async () => {
    const storage = memoryStorage();
    const { server, saves } = fakeServer({
      model: createDefaultContentEditorLayout("strings"),
      hiddenViews: [],
      updatedAt: "2026-12-01T00:00:00.000Z",
    });
    const { layout, controller } = setup(storage);
    controller.configure({ server });
    controller.start();
    layout.openFamily("strings");
    await settle();
    // The account's copy was adopted; adopting it isn't a change to send back.
    expect(saves).toEqual([]);

    // The library adjusting sizes on its own isn't a newer layout.
    layout.handleModelChanged(layout.model!, { reason: "resize", isUserInteraction: false });
    await settle();
    expect(saves).toEqual([]);

    const moved = hideContentEditorLayoutView(layout.model!, "qa");
    layout.handleModelChanged(moved, userChange("close"));
    await settle();
    expect(saves).toHaveLength(1);
    expect(saves[0].model).toEqual(moved);
    expect(saves[0].hiddenViews).toContain("qa");
    expect(storage.items.get(UPDATED_AT_KEY)).toBe(SERVER_TIME);
    controller.dispose();
  });

  it("doesn't send a layout loaded from the account back to it", async () => {
    const grid = createContentEditorLayoutPreset("review", "strings");
    const storage = memoryStorage();
    const { server, saves } = fakeServer({ model: grid, hiddenViews: [], updatedAt: SERVER_TIME });
    const { layout, controller } = setup(storage);
    controller.configure({ server });
    controller.start();
    layout.openFamily("strings");
    layout.setHostMounted(true);
    await settle();

    // With the host on screen, the account's layout goes through `setModel`.
    expect(layout.pendingModel).toEqual(normalizeContentEditorLayout(grid, "strings"));
    layout.handleModelChanged(layout.pendingModel!, {
      reason: "set-model",
      isUserInteraction: false,
    });
    await settle();
    expect(saves).toEqual([]);
    expect(layout.canUndo).toBe(false);

    // A preset someone picks afterwards is theirs, and is saved.
    layout.applyPreset("visual");
    layout.handleModelChanged(layout.pendingModel!, {
      reason: "set-model",
      isUserInteraction: false,
    });
    await settle();
    expect(saves).toHaveLength(1);
    controller.dispose();
  });

  it("applies a newer layout from the account after an area is tucked for the open file", async () => {
    const VISUAL_LAYOUT_KEY = "content-editor-layout:v1:visual";
    const VISUAL_UPDATED_AT_KEY = "content-editor-layout-updated-at:v1:visual";
    const arranged = moveContentEditorLayoutViewToSlot(
      createContentEditorLayoutPreset("visual", "visual"),
      "glossary",
      "bottom",
    );
    const newer = createContentEditorLayoutPreset("review", "visual");
    const storage = memoryStorage({
      [VISUAL_LAYOUT_KEY]: JSON.stringify(arranged),
      [VISUAL_UPDATED_AT_KEY]: "2026-12-01T00:00:00.000Z",
    });
    const { server, saves } = fakeServer({ model: newer, hiddenViews: [], updatedAt: SERVER_TIME });
    const layout = new ContentEditorLayoutStore({
      readSavedLayout: () => JSON.parse(storage.getItem(VISUAL_LAYOUT_KEY)!) as unknown,
    });
    const controller = new ContentEditorLayoutPersistenceController(
      { layout },
      { storage, debounceMs: 0 },
    );
    const applyPending = () =>
      layout.handleModelChanged(layout.pendingModel!, {
        reason: "set-model",
        isUserInteraction: false,
      });
    controller.configure({ server });
    controller.start();
    layout.openFamily("visual");
    layout.setHostMounted(true);
    // The bottom area holds only panels that don't apply to this file, so it's tucked
    // before the account's layout arrives. That isn't a change of the person's own.
    layout.setUnavailableViews(["glossary", "unicode"]);
    applyPending();
    expect(layout.lastChangeIsOwn).toBe(false);
    await settle();

    expect(layout.pendingModel).not.toBeNull();
    applyPending();
    await settle();
    expect(layout.savedModel).toEqual(normalizeContentEditorLayout(newer, "visual"));
    expect(JSON.parse(storage.items.get(VISUAL_LAYOUT_KEY)!)).toEqual(layout.savedModel);
    expect(storage.items.get(VISUAL_UPDATED_AT_KEY)).toBe(SERVER_TIME);
    expect(saves).toEqual([]);
    controller.dispose();
  });

  it("doesn't save popout windows: their panels dock back when the layout loads", async () => {
    const storage = memoryStorage();
    const { server, saves } = fakeServer(null);
    const { layout, controller } = setup(storage);
    controller.configure({ server });
    controller.start();
    layout.openFamily("strings");
    await settle();
    saves.length = 0;

    const main = hideContentEditorLayoutView(layout.model!, "qa");
    layout.handlePopoutModelChanged("popout-1", createDefaultContentEditorLayout("strings"));
    layout.handleModelChanged(main, userChange("tear-off"));
    await settle();

    expect(saves).toHaveLength(1);
    expect(collectLayoutViewIds(saves[0].model).has("qa")).toBe(false);
    expect(saves[0].hiddenViews).not.toContain("qa");

    const elsewhere = new ContentEditorLayoutStore({
      readSavedLayout: () => saves[0].model,
      readHiddenViews: () => saves[0].hiddenViews,
    });
    elsewhere.openFamily("strings");
    expect(collectLayoutViewIds(elsewhere.model!).has("qa")).toBe(true);
    controller.dispose();
  });

  it("keeps layouts in this browser when the account can't be reached", async () => {
    const storage = memoryStorage();
    const server: ContentEditorLayoutServer = {
      load: vi.fn(async () => {
        throw new Error("offline");
      }),
      save: vi.fn(async () => {
        throw new Error("offline");
      }),
    };
    const { layout, controller } = setup(storage);
    controller.configure({ server });
    controller.start();
    layout.openFamily("strings");
    await settle();

    const moved = hideContentEditorLayoutView(layout.model!, "qa");
    layout.handleModelChanged(moved, userChange("close"));
    await settle();
    expect(JSON.parse(storage.items.get(LAYOUT_KEY)!)).toEqual(moved);
    // Still stamped as newer, so the next visit sends it.
    expect(storage.items.get(UPDATED_AT_KEY)).toBeTruthy();
    controller.dispose();
  });
});
