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
import { expect, fn } from "storybook/test";

import {
  hyperlabAudiencesFixture,
  hyperlabCheckoutFlag,
  hyperlabDistributionsFixture,
  hyperlabThemeFlag,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import {
  failedToLoad,
  loaded,
  renderSentenceLink,
  sampleLink,
} from "@/packages/hyperlab/showing-pages/loaded.fixture";
import { CreateExperimentStore } from "./create-experiment-store";

import { HyperlabCreateExperimentPage } from "./create-experiment-page";

const meta = {
  title: "Packages/Hyperlab/Creating experiments/HyperlabCreateExperimentPage",
  component: HyperlabCreateExperimentPage,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  // Every story gets its own draft.
  render: function Render(args) {
    const [store] = useState(() => new CreateExperimentStore("Asia/Tokyo"));
    return <HyperlabCreateExperimentPage {...args} store={store} />;
  },
  args: {
    store: new CreateExperimentStore("Asia/Tokyo"),
    flags: loaded([hyperlabCheckoutFlag, hyperlabThemeFlag]),
    distributions: loaded(hyperlabDistributionsFixture),
    audiences: hyperlabAudiencesFixture,
    onSave: fn(async () => {}),
    renderIssueLink: renderSentenceLink,
    renderAudienceLink: () => sampleLink,
    renderPackComparison: () => null,
  },
} satisfies Meta<typeof HyperlabCreateExperimentPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Name" })).toBeInTheDocument();
  },
};

/** The second step of a test of two versions: who sees it, how they are split, and when. */
export const TrafficOfTwoVersions: Story = {
  render: function Render(args) {
    const [store] = useState(() => {
      const draft = new CreateExperimentStore("Asia/Tokyo");
      draft.setName("Japan checkout headline");
      draft.setKind("ab");
      for (const variant of draft.variants) {
        for (const flag of variant.flags) {
          draft.patchFlag(variant.id, flag.id, { isNew: true, newFlagKey: "checkout-headline" });
        }
      }
      draft.goTo("traffic");
      return draft;
    });
    return <HyperlabCreateExperimentPage {...args} store={store} />;
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("slider")).toHaveLength(3);
    await expect(canvas.getByRole("heading", { name: "How traffic is split" })).toBeInTheDocument();
  },
};

/** What is missing shows beside its field. */
export const ProblemsShown: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save draft" }));
    await expect((await canvas.findAllByRole("alert")).length).toBeGreaterThan(0);
    await expect(args.onSave).not.toHaveBeenCalled();
  },
};

export const CouldNotLoadFlags: Story = {
  args: { flags: failedToLoad() },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toBeInTheDocument();
  },
};
