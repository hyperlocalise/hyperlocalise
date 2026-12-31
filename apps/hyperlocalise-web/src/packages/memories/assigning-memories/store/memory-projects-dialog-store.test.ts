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

import type { MemoryProject } from "../memory-project";

import { MemoryProjectsDialogStore } from "./memory-projects-dialog-store";

const MEMORY = { memoryId: "product", name: "Product" };
const WEB = {
  projectId: "web",
  projectName: "Web",
  targetLocales: ["fr"],
  memories: [{ memoryId: "brand", name: "Brand" }],
};

function createStore() {
  return new MemoryProjectsDialogStore(MEMORY, [
    {
      projectId: "mobile",
      projectName: "Mobile app",
      role: "working",
      autoPromote: false,
      matchPenalty: 0,
      targetLocales: ["fr"],
      memories: [{ ...MEMORY }, { memoryId: "brand", name: "Brand" }],
    } satisfies MemoryProject,
  ]);
}

const NOTHING = { attach: [], update: [], detach: [], orders: [] };

/** Puts the two of a project in the other order. */
function turnAround(store: MemoryProjectsDialogStore, projectId: string) {
  const { order } = store.projects.find((project) => project.projectId === projectId)!;
  store.setOrder(projectId, order.toReversed());
}

describe("MemoryProjectsDialogStore", () => {
  it("collects every change for one save, and only what changed", () => {
    const store = createStore();
    expect(store.isDirty).toBe(false);
    store.add(WEB);
    turnAround(store, "web");
    store.setMatchPenalty("mobile", 10);
    turnAround(store, "mobile");
    expect(store.changes).toEqual({
      attach: [{ projectId: "web", role: "reference", matchPenalty: 0 }],
      update: [{ projectId: "mobile", matchPenalty: 10 }],
      detach: [],
      orders: [
        { projectId: "mobile", memoryIds: ["brand", "product"] },
        { projectId: "web", memoryIds: ["product", "brand"] },
      ],
    });
  });

  it("adds a project with the memory last, as read-only", () => {
    const store = createStore();
    store.add(WEB);
    expect(store.projects[1]).toMatchObject({ role: "reference" });
    expect(store.projects[1]!.order.map((memory) => memory.memoryId)).toEqual(["brand", "product"]);
    expect(store.changes.orders).toEqual([]);
  });

  it("sends promotion only for a Master memory", () => {
    const store = createStore();
    store.setRole("mobile", "master");
    expect(store.changes.update).toEqual([
      { projectId: "mobile", role: "master", autoPromote: true },
    ]);
    store.setAutoPromote("mobile", false);
    expect(store.changes.update[0]).toMatchObject({ autoPromote: false });
    store.setRole("mobile", "working");
    expect(store.changes).toEqual(NOTHING);
  });

  it("has nothing to save once every change is taken back", () => {
    const store = createStore();
    turnAround(store, "mobile");
    turnAround(store, "mobile");
    store.add(WEB);
    store.remove("web");
    store.remove("mobile");
    expect(store.changes.detach).toEqual(["mobile"]);
    const [removed] = store.assignable([WEB]);
    expect(removed!.projectId).toBe("mobile");
    store.add(removed!);
    expect(store.changes).toEqual(NOTHING);
    expect(store.isDirty).toBe(false);
  });

  it("offers a removed project only when it matches the search", () => {
    const store = createStore();
    store.remove("mobile");
    store.setSearch("web");
    expect(store.assignable([WEB]).map((project) => project.projectId)).toEqual(["web"]);
  });
});
