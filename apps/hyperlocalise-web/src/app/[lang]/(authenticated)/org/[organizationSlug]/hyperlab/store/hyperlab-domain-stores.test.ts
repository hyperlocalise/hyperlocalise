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
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import type {
  HyperlabAudience,
  HyperlabExperiment,
  HyperlabFlag,
  HyperlabFlagConfig,
  HyperlabVariant,
} from "../_components/hyperlab-api";
import { hyperlabQueryKeys } from "../_components/hyperlab-api";
import { emptyRuleGroup } from "@/packages/hyperlab/building-audiences/audience-criterion";
import { createHyperlabAudienceQuerySource } from "../_components/hyperlab-queries";
import { HyperlabAudienceStore } from "@/packages/hyperlab/building-audiences/audience-store";
import { HyperlabExperimentStore } from "@/packages/hyperlab/running-experiments/experiment-store";
import { HyperlabFlagStore } from "@/packages/hyperlab/editing-flags/flag-store";
import { createHyperlabWorkspace } from "./hyperlab-orchestrator";
import { HyperlabUiStore } from "./hyperlab-ui-store";

const sampleFlag: HyperlabFlag = {
  id: "flag-1",
  key: "checkout-cta",
  description: "Checkout CTA copy",
  kind: "config",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const sampleConfig: HyperlabFlagConfig = {
  flagId: "flag-1",
  value: { label: "Buy now" },
};

const sampleAudience: HyperlabAudience = {
  id: "audience-1",
  name: "Pro customers",
  description: "Paid plans",
  criterion: {
    type: "attribute",
    name: "plan",
    match: "exact",
    value: "pro",
  },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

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

describe("HyperlabFlagStore", () => {
  it("tracks dirty state for description and config text", () => {
    const store = new HyperlabFlagStore();
    store.applyServer(sampleFlag, sampleConfig);

    expect(store.isDirty).toBe(false);

    store.setDescription("Updated");
    expect(store.isDirty).toBe(true);

    store.markDescriptionSaved("Updated");
    expect(store.isDirty).toBe(false);

    store.setConfigText('{"label":"Updated"}');
    expect(store.isDirty).toBe(true);
  });

  it("keeps unsaved text through a refresh, and formats only valid JSON", () => {
    const store = new HyperlabFlagStore();
    store.applyServer(sampleFlag, sampleConfig);
    store.setConfigText('{"label":');
    store.formatConfig();
    store.applyServer({ ...sampleFlag, description: "From server" }, sampleConfig);

    expect(store.description).toBe("From server");
    expect(store.configText).toBe('{"label":');
    store.setConfigText('{"label":"New"}');
    store.formatConfig();
    expect(store.configText).toBe('{\n  "label": "New"\n}');
  });
});

describe("HyperlabAudienceStore", () => {
  it("hydrates from server data and tracks criterion edits", () => {
    const store = new HyperlabAudienceStore();
    store.applyServer(sampleAudience);

    expect(store.name).toBe("Pro customers");
    expect(store.isDirty).toBe(false);

    store.setName("Enterprise customers");
    expect(store.isDirty).toBe(true);

    store.markSaved(store.currentDraft, sampleAudience);
    expect(store.isDirty).toBe(false);
  });

  it("does not replace a draft when someone else saves the audience", () => {
    const queryClient = new QueryClient();
    const queryKey = hyperlabQueryKeys.audience("acme", sampleAudience.id);
    const serve = (audience: HyperlabAudience) => {
      queryClient.setQueryData(queryKey, { audience });
      vi.runAllTimers();
    };
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    serve(sampleAudience);
    const store = new HyperlabAudienceStore();
    const detach = store.attachSource(
      createHyperlabAudienceQuerySource(queryClient, {
        organizationSlug: "acme",
        audienceId: sampleAudience.id,
      }),
    );
    store.setName("My name");
    const newer = { ...sampleAudience, name: "Their name", updatedAt: "2026-01-02T00:00:00.000Z" };
    serve(newer);

    expect(store.name).toBe("My name");
    expect(store.hasNewer).toBe(true);
    expect(store.baseUpdatedAt).toBe(sampleAudience.updatedAt);

    store.keepDraft();
    expect(store.name).toBe("My name");
    expect(store.isDirty).toBe(true);
    expect(store.baseUpdatedAt).toBe(newer.updatedAt);

    serve({ ...newer, name: "Third", updatedAt: "2026-01-03T00:00:00.000Z" });
    store.useNewer();
    expect(store.name).toBe("Third");
    expect(store.isDirty).toBe(false);

    detach();
    serve({ ...newer, name: "Fourth", updatedAt: "2026-01-04T00:00:00.000Z" });
    expect(store.name).toBe("Third");
  });

  it("starts a new audience with one empty rule and nothing to save", () => {
    const store = new HyperlabAudienceStore();
    store.startNew();
    expect(store.group.type).toBe("and");
    expect(store.group.rules).toHaveLength(1);
    expect(store.isDirty).toBe(false);
  });

  it("resets cleanly", () => {
    const store = new HyperlabAudienceStore();
    store.applyServer(sampleAudience);
    store.clear();

    expect(store.name).toBe("");
    expect(JSON.stringify(store.group)).toBe(JSON.stringify(emptyRuleGroup()));
    expect(store.isDirty).toBe(false);
  });
});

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
});

describe("HyperlabUiStore", () => {
  it("tracks ephemeral UI state", () => {
    const store = new HyperlabUiStore();

    store.setAddVariantOpen(true);
    store.setVariantKey("variant-c");
    store.setVariantSheetOpen("variant-b", true);

    expect(store.addVariantOpen).toBe(true);
    expect(store.variantKey).toBe("variant-c");
    expect(store.isVariantSheetOpen("variant-b")).toBe(true);

    store.resetAddVariantDialog();
    expect(store.addVariantOpen).toBe(false);
    expect(store.variantKey).toBe("");
  });

  it("tracks create-dialog open state and drafts", () => {
    const store = new HyperlabUiStore();

    store.setCreateFlagOpen(true);
    store.patchCreateFlagDraft({ key: "checkout-cta", kind: "config" });

    expect(store.createFlagDraft).toMatchObject({ key: "checkout-cta", kind: "config" });

    store.setCreateFlagOpen(false);

    expect(store.createFlagOpen).toBe(false);
    expect(store.createFlagDraft.key).toBe("");
  });
});

describe("HyperlabWorkspaceOrchestrator", () => {
  it("routes server snapshots to domain stores", () => {
    const workspace = createHyperlabWorkspace();

    workspace.ingestFlag(sampleFlag, sampleConfig);
    workspace.audience.applyServer(sampleAudience);
    workspace.ingestExperiment(sampleExperiment, sampleVariants);

    expect(workspace.flag.description).toBe("Checkout CTA copy");
    expect(workspace.audience.name).toBe("Pro customers");
    expect(workspace.experiment.name).toBe("Homepage hero");

    workspace.clear();
    expect(workspace.flag.isDirty).toBe(false);
    expect(workspace.audience.name).toBe("");
    expect(workspace.experiment.name).toBe("");
  });

  it("keeps variant audience and flag value edits through a refresh until discarded", () => {
    const { experiment } = createHyperlabWorkspace();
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
    const { experiment } = createHyperlabWorkspace();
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
