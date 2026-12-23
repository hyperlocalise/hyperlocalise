/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorGroupVariantsRegistry } from "./content-editor-group-variants-registry";
import { createGroup, occurrence } from "./content-editor-group-variants.fixture";

describe("ContentEditorGroupVariantsRegistry", () => {
  it("finds a mounted group by row and locale until it unregisters", () => {
    const registry = new ContentEditorGroupVariantsRegistry();
    const { controller } = createGroup();

    const unregister = registry.register(controller);
    expect(registry.get("k1", "fr")).toBe(controller);
    expect(registry.get("k1", "de")).toBeNull();

    unregister();
    expect(registry.get("k1", "fr")).toBeNull();
  });

  it("holds routed text until the group registers", () => {
    const registry = new ContentEditorGroupVariantsRegistry();
    const { controller, group } = createGroup();

    registry.expect("k1", "fr");
    expect(registry.routeText("k1", "fr", "Membre actif")).toBe(true);
    expect(group.variants[0]!.text).toBe("Membre");

    registry.register(controller);
    expect(group.variants[0]!.text).toBe("Membre actif");
    expect(group.focusedVariantId).toBe(group.variants[0]!.id);
  });

  it("does not leave routed text for the single-target draft once a group is mounted", () => {
    const registry = new ContentEditorGroupVariantsRegistry();
    const { controller, group } = createGroup();
    group.variants[0]!.pendingAction = "save";
    group.variants[1]!.pendingAction = "save";
    registry.register(controller);

    expect(registry.routeText("k1", "fr", "Membre actif")).toBe(true);
    expect(group.variants[0]!.text).toBe("Membre");
    expect(group.variants[1]!.text).toBe("Adhérent");
  });

  it("holds a match until the busy translation can take it", async () => {
    let finish!: () => void;
    const saveVariant = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { controller, group } = createGroup({ saveVariant });
    const first = group.variants[0]!;
    first.change("Membre actif");
    const saving = controller.approve(first);
    const registry = new ContentEditorGroupVariantsRegistry();
    registry.register(controller);

    expect(registry.routeText("k1", "fr", "Membre retenu")).toBe(true);
    expect(first.text).toBe("Membre actif");

    finish();
    await saving;
    expect(first.text).toBe("Membre retenu");
  });

  it("applies a held match to the translation it was chosen for after focus changes", async () => {
    let finish!: () => void;
    const saveVariant = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { controller, group } = createGroup({ saveVariant });
    const [first, second] = group.variants;
    first!.change("Membre actif");
    const saving = controller.approve(first!);
    const registry = new ContentEditorGroupVariantsRegistry();
    registry.register(controller);

    expect(registry.routeText("k1", "fr", "Membre retenu")).toBe(true);
    controller.focus(second!);

    finish();
    await saving;
    expect(first!.text).toBe("Membre retenu");
    expect(second!.text).toBe("Adhérent");
  });

  it("holds text that arrives before registration while the target is still saving", async () => {
    let finish!: () => void;
    const saveVariant = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { controller, group } = createGroup({ saveVariant });
    const first = group.variants[0]!;
    first.change("Membre actif");
    const saving = controller.approve(first);
    const registry = new ContentEditorGroupVariantsRegistry();
    registry.expect("k1", "fr");
    expect(registry.routeText("k1", "fr", "Membre retenu")).toBe(true);

    registry.register(controller);
    expect(first.text).toBe("Membre actif");

    finish();
    await saving;
    expect(first.text).toBe("Membre retenu");
  });

  it("rehomes a held match onto the merged translation after variants converge", async () => {
    let finish!: () => void;
    const saveVariant = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const { controller, group, drafts } = createGroup({ saveVariant });
    const applying = controller.applyTextToAll("Membre");
    const registry = new ContentEditorGroupVariantsRegistry();
    registry.register(controller);
    expect(registry.routeText("k1", "fr", "Membre retenu")).toBe(true);

    finish();
    await applying;

    controller.sync([
      {
        text: "Membre",
        isApproved: false,
        occurrences: [occurrence("k1"), occurrence("k2"), occurrence("k3", true)],
      },
    ]);
    controller.attach();

    expect(group.variants).toHaveLength(1);
    expect(group.variants[0]!.text).toBe("Membre retenu");
    expect(drafts.cells.size).toBe(1);
    expect(drafts.dirty).toBe(true);
  });

  it("applies a held match to the merged translation when variants converge before flush", () => {
    const { controller, group, drafts } = createGroup();
    group.variants[0]!.pendingAction = "save";
    group.variants[1]!.pendingAction = "save";
    expect(group.useText("Membre retenu")).toBe(true);

    controller.sync([
      {
        text: "Membre",
        isApproved: false,
        occurrences: [occurrence("k1"), occurrence("k2"), occurrence("k3", true)],
      },
    ]);
    controller.attach();

    expect(group.variants[0]!.text).toBe("Membre retenu");
    expect(drafts.cells.size).toBe(1);
  });
});
