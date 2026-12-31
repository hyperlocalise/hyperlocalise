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

import type { GlossaryProject } from "../glossary-project";

import {
  GlossaryProjectsDialogStore,
  projectLanguageCoverage,
} from "./glossary-projects-dialog-store";

function createStore() {
  return new GlossaryProjectsDialogStore([
    {
      projectId: "mobile",
      projectName: "Mobile app",
      priority: 0,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      externalUrl: null,
      glossaries: [
        {
          glossaryId: "brand",
          name: "Brand",
          icon: { type: "emoji", emoji: "🎨", color: "blush" },
        },
        { glossaryId: "legal", name: "Legal" },
      ],
    },
  ] as unknown as GlossaryProject[]);
}

/** Puts the two of a project in the other order. */
function turnAround(store: GlossaryProjectsDialogStore, projectId: string) {
  const { order } = store.projects.find((project) => project.projectId === projectId)!;
  store.setOrder(projectId, order.toReversed());
}

describe("GlossaryProjectsDialogStore", () => {
  it("collects adds, removes and new orders for one save", () => {
    const store = createStore();
    expect(store.isDirty).toBe(false);
    expect(store.projects[0]!.order.map(({ icon }) => icon?.color)).toEqual(["blush", undefined]);

    store.add({ id: "web", name: "Web" });
    turnAround(store, "mobile");
    expect(store.changes).toEqual({
      attach: ["web"],
      detach: [],
      orders: [{ projectId: "mobile", glossaryIds: ["legal", "brand"] }],
    });

    store.remove("mobile");
    expect(store.changes).toEqual({ attach: ["web"], detach: ["mobile"], orders: [] });
  });

  it("has nothing to save once every change is taken back", () => {
    const store = createStore();
    turnAround(store, "mobile");
    turnAround(store, "mobile");
    store.add({ id: "web", name: "Web" });
    store.remove("web");
    store.remove("mobile");
    store.add({ id: "mobile", name: "Mobile app" });
    expect(store.isDirty).toBe(false);
  });

  it("offers projects that match the search and are not added", () => {
    const store = createStore();
    const projects = [
      { id: "mobile", name: "Mobile app" },
      { id: "web", name: "Web" },
      { id: "help", name: "Help center" },
    ];
    expect(store.assignable(projects).map(({ id }) => id)).toEqual(["web", "help"]);
    store.setSearch(" HELP ");
    expect(store.assignable(projects).map(({ id }) => id)).toEqual(["help"]);
  });
});

it("splits a project's languages by whether the glossary covers them", () => {
  expect(projectLanguageCoverage(["es-ES", "fr-FR", "de-DE"], ["en-US", "fr-FR", "de-DE"])).toEqual(
    {
      covered: ["fr-FR", "de-DE"],
      missing: ["es-ES"],
    },
  );
});
