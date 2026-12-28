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
  hyperlabCheckoutFlag,
  hyperlabFlagUsage,
  hyperlabNoUsage,
  hyperlabThemeConfig,
  hyperlabThemeFlag,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import {
  failedToLoad,
  loaded,
  renderNamedLink,
  renderSentenceLink,
  stillLoading,
} from "@/packages/hyperlab/showing-pages/loaded.fixture";
import { HyperlabFlagStore } from "./flag-store";

import { HyperlabFlagPage } from "./flag-page";

const checkout = {
  flag: hyperlabCheckoutFlag,
  config: { flagId: hyperlabCheckoutFlag.id, value: null },
  usage: hyperlabFlagUsage,
};
const theme = { flag: hyperlabThemeFlag, config: hyperlabThemeConfig, usage: hyperlabNoUsage };

const meta = {
  title: "Packages/Hyperlab/Editing flags/HyperlabFlagPage",
  component: HyperlabFlagPage,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  // Every story gets its own unsaved flag.
  render: function Render(args) {
    const [store] = useState(() => {
      const next = new HyperlabFlagStore();
      if (args.detail.data) {
        next.applyServer(args.detail.data.flag, args.detail.data.config);
      }
      return next;
    });
    return <HyperlabFlagPage {...args} store={store} />;
  },
  args: {
    store: new HyperlabFlagStore(),
    detail: loaded(checkout),
    canWrite: true,
    onSaveDescription: fn(async () => {}),
    onSaveConfig: fn(async () => {}),
    onReload: fn(async () => {}),
    onUsageChange: fn(),
    onDelete: fn(async () => {}),
    onDeleted: fn(),
    onRemoveAssignment: fn(async () => {}),
    onReloadAssignments: fn(async () => {}),
    renderAssignmentDialog: () => null,
    renderIssueLink: renderSentenceLink,
    renderExperimentLink: renderNamedLink,
  },
} satisfies Meta<typeof HyperlabFlagPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "japan-checkout-cta" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Japan checkout headline" })).toBeInTheDocument();
  },
};

/** A flag that gives every visitor the same JSON value. */
export const AlwaysOnValue: Story = {
  args: { detail: loaded(theme) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "homepage-theme" })).toBeInTheDocument();
  },
};

/** Nothing is saved until people press Save changes. */
export const NotSaved: Story = {
  args: { detail: loaded(theme) },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Description" }), " in two colors");
    await expect(canvas.getByText("Not saved")).toBeInTheDocument();
    await expect(args.onSaveDescription).not.toHaveBeenCalled();
  },
};

/** A value that isn't JSON stays as it was typed, and is not sent. */
export const WrongValue: Story = {
  args: { detail: loaded(theme) },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "JSON value" }), ",");
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await expect(await canvas.findByText("1 field to fix")).toBeInTheDocument();
    await expect(args.onSaveConfig).not.toHaveBeenCalled();
  },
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
