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

import type { HyperlabExperiment, HyperlabVariant } from "./experiment";
import { HyperlabExperimentStore } from "./experiment-store";

const sampleExperiment: HyperlabExperiment = {
  id: "experiment-1",
  name: "Homepage hero",
  status: "draft",
  kind: "ab",
  audienceId: "audience-1",
  rolloutPercentage: 5000,
  startAt: "2026-06-01T09:00:00.000Z",
  endAt: "2026-06-30T17:00:00.000Z",
  timezone: "UTC",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const sampleVariants: HyperlabVariant[] = [
  {
    id: "variant-control",
    experimentId: "experiment-1",
    key: "control",
    isControl: true,
    audienceId: null,
    rolloutPercentage: 5000,
  },
  {
    id: "variant-b",
    experimentId: "experiment-1",
    key: "variant-b",
    isControl: false,
    audienceId: null,
    rolloutPercentage: 5000,
  },
];

describe("HyperlabExperimentStore", () => {
  it("tracks details, rollout, and split dirty state independently", () => {
    const store = new HyperlabExperimentStore();
    store.applyServer(sampleExperiment, sampleVariants);

    expect(store.detailsDirty).toBe(false);
    expect(store.rolloutDirty).toBe(false);
    expect(store.splitDirty).toBe(false);
    expect(store.splitTotal).toBe(10000);

    store.setName("Updated experiment");
    expect(store.detailsDirty).toBe(true);
    expect(store.rolloutDirty).toBe(false);

    store.markDetailsSaved();
    expect(store.detailsDirty).toBe(false);

    store.setRolloutPercentage(2500);
    expect(store.rolloutDirty).toBe(true);

    store.markRolloutSaved();
    expect(store.rolloutDirty).toBe(false);

    store.setVariantSplit("variant-b", 4000);
    expect(store.splitDirty).toBe(true);
    expect(store.splitTotal).toBe(9000);

    store.setVariantSplit("variant-b", 5000);
    store.markSplitsSaved();
    expect(store.splitDirty).toBe(false);
  });

  it("preserves dirty splits when unrelated experiment metadata refreshes", () => {
    const store = new HyperlabExperimentStore();
    store.applyServer(sampleExperiment, sampleVariants);

    store.setVariantSplit("variant-b", 4000);
    expect(store.splitDirty).toBe(true);

    store.applyServer({ ...sampleExperiment, name: "Renamed on server" }, sampleVariants);

    expect(store.name).toBe("Renamed on server");
    expect(store.variantSplits["variant-b"]).toBe(4000);
    expect(store.splitDirty).toBe(true);
  });

  it("preserves dirty details when rollout metadata refreshes", () => {
    const store = new HyperlabExperimentStore();
    store.applyServer(sampleExperiment, sampleVariants);

    store.setName("Pending name edit");
    store.applyServer({ ...sampleExperiment, rolloutPercentage: 2500 }, sampleVariants);

    expect(store.name).toBe("Pending name edit");
    expect(store.detailsDirty).toBe(true);
    expect(store.rolloutPercentage).toBe(2500);
    expect(store.rolloutDirty).toBe(false);
  });

  it("keeps variant audience and flag value edits through a refresh until discarded", () => {
    const experiment = new HyperlabExperimentStore();
    experiment.applyServer(sampleExperiment, sampleVariants);
    const variant = experiment.serverVariants.find((item) => item.id === "variant-b")!;

    experiment.setVariantAudience("variant-b", "audience-2");
    experiment.applyServer(sampleExperiment, sampleVariants);
    expect(experiment.variantAudience(variant)).toBe("audience-2");
    expect(experiment.isDirty).toBe(true);
    experiment.discardChanges();
    expect(experiment.isDirty).toBe(false);

    experiment.setFlagValueDraft("assignment-1", "tru");
    expect(experiment.isDirty).toBe(true);
    // Edited again while the first value was being saved.
    experiment.markFlagValueSaved("assignment-1", "true");
    expect(experiment.isDirty).toBe(true);
    experiment.markFlagValueSaved("assignment-1", "tru");
    expect(experiment.isDirty).toBe(false);
  });

  it("keeps what was typed while a save was running", () => {
    const experiment = new HyperlabExperimentStore();
    experiment.applyServer(sampleExperiment, sampleVariants);
    experiment.setName("Sent");
    const sent = experiment.detailsDraft;
    experiment.setName("Sent and more");
    experiment.markDetailsSaved(sent);
    experiment.applyServer({ ...sampleExperiment, name: "Sent" }, sampleVariants);
    expect(experiment.name).toBe("Sent and more");
    expect(experiment.detailsDirty).toBe(true);
  });
});
