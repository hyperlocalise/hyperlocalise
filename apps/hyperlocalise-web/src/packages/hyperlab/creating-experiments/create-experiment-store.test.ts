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

import { CreateExperimentStore, packsById } from "./create-experiment-store";

const PACK = {
  id: "dist_1",
  name: "Checkout strings",
  hash: "a".repeat(32),
  branch: "main",
  format: "json",
  projectId: "prj_1",
  projectName: "Store",
  destinationName: null,
  releaseSequence: 3,
  locales: ["fr-FR"],
};

function abStore() {
  const store = new CreateExperimentStore("Asia/Tokyo");
  store.setName("Checkout headline");
  store.setKind("ab");
  return store;
}

describe("CreateExperimentStore", () => {
  it("saves a flag-only on/off draft with one control and no content", () => {
    const store = new CreateExperimentStore("Asia/Tokyo");
    store.setName("  Banner  ");
    const [control] = store.activeVariants;
    store.addFlag(control.id, true);
    store.patchFlag(control.id, store.activeVariants[0].flags[0].id, {
      newFlagKey: "banner",
      valueText: '"blue"',
    });

    expect(store.canSave).toBe(true);
    expect(store.payload).toMatchObject({
      name: "Banner",
      kind: "toggle",
      timezone: "Asia/Tokyo",
      variants: [
        {
          key: "control",
          isControl: true,
          rolloutPercentage: 10_000,
          distributionId: null,
          flags: [{ newFlagKey: "banner", enabled: true, payload: "blue" }],
        },
      ],
    });
    expect(store.readinessIssues(new Map())).toEqual([]);
  });

  it("splits a three-variant test across exactly 100%, and moves the control when it goes", () => {
    const store = abStore();
    store.addVariant();
    expect(store.variants.map((variant) => variant.rolloutPercentage)).toEqual([3333, 3333, 3334]);
    expect(new Set(store.variants.map((variant) => variant.key)).size).toBe(3);

    store.removeVariant(store.variants[0].id);
    expect(store.variants.map((variant) => variant.isControl)).toEqual([true, false]);
    expect(store.splitTotal).toBe(10_000);
    // A test always compares two versions.
    store.removeVariant(store.variants[0].id);
    expect(store.variants).toHaveLength(2);
  });

  it("keeps the other variants when the type changes back and forth", () => {
    const store = abStore();
    store.patchVariant(store.variants[1].id, { key: "short", distributionId: PACK.id });
    store.setKind("toggle");
    expect(store.payload.variants).toHaveLength(1);
    store.setKind("ab");
    expect(store.payload.variants[1]).toMatchObject({ key: "short", distributionId: PACK.id });
  });

  it("never saves an audience the on/off page does not show", () => {
    const store = abStore();
    store.patchVariant(store.variants[0].id, { audienceId: "audience-1" });
    expect(store.payload.variants[0].audienceId).toBe("audience-1");
    store.setKind("toggle");
    expect(store.payload.variants[0].audienceId).toBeNull();
  });

  it("stops at the first step with a problem and points to its field", () => {
    const store = abStore();
    store.patchVariant(store.variants[1].id, { key: "control" });
    store.goTo("review");
    expect(store.step).toBe("content");
    expect(store.problemFor(store.variants[1].id)).toBe("key_taken");

    store.patchVariant(store.variants[1].id, { key: "short", rolloutPercentage: 6000 });
    store.goTo("review");
    expect(store.step).toBe("traffic");
    expect(store.problemFor(null, ["split_total"])).toBe("split_total");

    store.splitEvenly();
    store.goTo("review");
    expect(store.step).toBe("review");
    // Going back never blocks or loses anything.
    store.goTo("content");
    expect(store.variants[1].key).toBe("short");
  });

  it("refuses the same flag twice and a value that is not JSON", () => {
    const store = abStore();
    const { id } = store.variants[0];
    store.addFlag(id, false);
    store.addFlag(id, false);
    const [first, second] = store.variants[0].flags;
    store.patchFlag(id, first.id, { flagId: "flag_1", valueText: "blue" });
    store.patchFlag(id, second.id, { flagId: "flag_1" });
    expect(store.contentIssues).toEqual([
      { code: "value_invalid", fieldId: first.id },
      { code: "flag_repeated", fieldId: second.id },
    ]);
  });

  it("saves the occurrence the person chose for a time that happens twice", () => {
    const store = new CreateExperimentStore("America/Los_Angeles");
    store.patchSchedule({
      startDate: "2027-11-07",
      startTime: "01:30",
      endDate: "2027-12-01",
    });
    expect(store.startWall.status).toBe("ambiguous");
    expect(store.payload.startAt).toBe("2027-11-07T08:30:00.000Z");
    store.patchSchedule({ startOccurrence: "later" });
    expect(store.payload.startAt).toBe("2027-11-07T09:30:00.000Z");
  });

  it("does not save audiences that a shared audience replaces", () => {
    const store = abStore();
    store.patchVariant(store.variants[1].id, { audienceId: "aud_1" });
    expect(store.payload.variants[1].audienceId).toBe("aud_1");
    store.setAudienceId("aud_2");
    expect(store.payload.variants[1].audienceId).toBeNull();
  });

  it("asks for a flag on a version that links content", () => {
    const store = abStore();
    store.patchVariant(store.variants[1].id, { distributionId: PACK.id });
    expect(store.readinessIssues(packsById([PACK])).map((issue) => issue.code)).toEqual([
      "no_enabled_flag",
      "pack_without_flag",
    ]);
  });
});
