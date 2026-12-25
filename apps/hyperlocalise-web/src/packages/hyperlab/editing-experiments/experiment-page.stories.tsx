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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn, waitFor } from "storybook/test";

import {
  hyperlabAbExperimentDetail,
  hyperlabAbTreatmentVariant,
  hyperlabAssignmentsFixture,
  hyperlabAudiencesFixture,
  hyperlabCheckoutFlag,
  hyperlabDistributionsFixture,
  hyperlabThemeFlag,
  hyperlabToggleExperimentDetail,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import {
  failedToLoad,
  loaded,
  renderSentenceLink,
  sampleLink,
  stillLoading,
} from "@/packages/hyperlab/showing-pages/loaded.fixture";
import { HyperlabExperimentStore } from "@/packages/hyperlab/running-experiments/experiment-store";
import type { ExperimentChanges } from "./experiment-changes";

import { HyperlabExperimentPage } from "./experiment-page";

const saved = async () => {};
const updateFlag = fn(saved);
const savedChanges: ExperimentChanges = {
  update: fn(saved),
  remove: fn(saved),
  addVariant: fn(async () => hyperlabAbTreatmentVariant),
  updateVariant: fn(saved),
  removeVariant: fn(saved),
  setPack: fn(saved),
  shareTraffic: fn(saved),
  createFlag: fn(async () => hyperlabCheckoutFlag),
  addFlag: fn(saved),
  updateFlag,
  removeFlag: fn(saved),
};

const meta = {
  title: "Packages/Hyperlab/Editing experiments/HyperlabExperimentPage",
  component: HyperlabExperimentPage,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  // Every story gets its own unsaved changes.
  render: function Render(args) {
    const [store] = useState(() => {
      const next = new HyperlabExperimentStore();
      if (args.detail.data) {
        next.applyServer(args.detail.data.experiment, args.detail.data.variants);
      }
      return next;
    });
    return <HyperlabExperimentPage {...args} store={store} />;
  },
  args: {
    store: new HyperlabExperimentStore(),
    changes: savedChanges,
    detail: loaded(hyperlabAbExperimentDetail),
    readiness: loaded({ ready: true, issues: [] }),
    flags: loaded([hyperlabCheckoutFlag, hyperlabThemeFlag]),
    assignments: loaded(hyperlabAssignmentsFixture),
    distributions: loaded(hyperlabDistributionsFixture),
    audiences: hyperlabAudiencesFixture,
    canWrite: true,
    onReload: fn(async () => {}),
    onCheckReadiness: fn(),
    onDeleted: fn(),
    visitorTest: null,
    packComparison: null,
    activity: null,
    listLink: sampleLink,
    renderIssueLink: renderSentenceLink,
    renderPackLink: (pack, label) => <a href={`#${pack.distributionId}`}>{label}</a>,
    renderAudienceLink: () => sampleLink,
  },
} satisfies Meta<typeof HyperlabExperimentPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(
      canvas.getByRole("heading", { name: "Japan checkout headline" }),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getAllByRole("switch")[0]!);
    await waitFor(() => expect(updateFlag).toHaveBeenCalled());
  },
};

/** A draft that can't start yet says why. */
export const NotReady: Story = {
  args: {
    detail: loaded(hyperlabToggleExperimentDetail),
    readiness: loaded({ ready: false, issues: [{ code: "no_enabled_flag", blocking: true }] }),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "France homepage banner" }),
    ).toBeInTheDocument();
  },
};

export const ReadOnly: Story = {
  args: { canWrite: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Add version" })).not.toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: { detail: stillLoading() },
};

export const CouldNotLoad: Story = {
  args: { detail: failedToLoad() },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toBeInTheDocument();
  },
};
