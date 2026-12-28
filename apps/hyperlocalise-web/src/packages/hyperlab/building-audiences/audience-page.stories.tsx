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
import { expect, fn, waitFor, within } from "storybook/test";

import {
  hyperlabAudienceUsage,
  hyperlabJapanAudience,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import {
  failedToLoad,
  loaded,
  renderNamedLink,
  sampleLink,
  stillLoading,
} from "@/packages/hyperlab/showing-pages/loaded.fixture";
import { HyperlabAudienceStore } from "./audience-store";

import { HyperlabAudiencePage } from "./audience-page";

const meta = {
  title: "Packages/Hyperlab/Building audiences/HyperlabAudiencePage",
  component: HyperlabAudiencePage,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  // Every story gets its own unsaved audience.
  render: function Render(args) {
    const [store] = useState(() => {
      const next = new HyperlabAudienceStore();
      if (args.isNew) {
        next.startNew();
      } else {
        next.applyServer(hyperlabJapanAudience);
      }
      return next;
    });
    return <HyperlabAudiencePage {...args} store={store} />;
  },
  args: {
    store: new HyperlabAudienceStore(),
    detail: loaded({ audience: hyperlabJapanAudience, usage: hyperlabAudienceUsage }),
    isNew: false,
    canWrite: true,
    onSave: fn(async () => hyperlabJapanAudience),
    onSaved: fn(async () => {}),
    onReload: fn(async () => null),
    onUsageChange: fn(),
    onNewer: fn(),
    onDelete: fn(async () => {}),
    onDeleted: fn(),
    listLink: sampleLink,
    renderExperimentLink: renderNamedLink,
  },
} satisfies Meta<typeof HyperlabAudiencePage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByDisplayValue("Visitors in Japan")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Japan checkout headline" })).toBeInTheDocument();
  },
};

/** A running experiment uses it, so the button opens a review first. */
export const NotSaved: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByDisplayValue("Visitors in Japan"), " and Korea");
    const bar = within(canvas.getByRole("region", { name: "Unsaved changes" }));
    await waitFor(() => expect(bar.getByText("1 unsaved change")).toBeVisible());
    await expect(canvas.getByRole("button", { name: "Review changes" })).toBeEnabled();
  },
};

export const New: Story = {
  args: { isNew: true, detail: stillLoading() },
};

export const ReadOnly: Story = {
  args: { canWrite: false },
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
