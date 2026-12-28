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
import { expect } from "storybook/test";

import { hyperlabOrganizationSlug } from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import {
  hyperlabEmptyMswHandlers,
  hyperlabErrorMswHandlers,
  hyperlabPopulatedMswHandlers,
} from "./hyperlab-msw-handlers";
import { HyperlabExperimentsPage } from "./hyperlab-experiments-page";

const meta = {
  title: "App/Hyperlab/Experiments",
  component: HyperlabExperimentsPage,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${hyperlabOrganizationSlug}/hyperlab/experiments`,
      },
    },
    msw: {
      handlers: hyperlabPopulatedMswHandlers,
    },
  },
  args: {
    organizationSlug: hyperlabOrganizationSlug,
    canWrite: true,
  },
} satisfies Meta<typeof HyperlabExperimentsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Experiments" })).toBeInTheDocument();
    await expect(
      await canvas.findByRole("link", { name: "Japan checkout headline" }),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("link", { name: "France homepage banner" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText(/^A\/B test/)).toBeInTheDocument();
    await expect(await canvas.findByText(/^On or off/)).toBeInTheDocument();
    await expect((await canvas.findAllByText("Running")).length).toBeGreaterThan(0);
    await expect((await canvas.findAllByText("Draft")).length).toBeGreaterThan(0);
    await expect(await canvas.findByRole("link", { name: "New experiment" })).toBeInTheDocument();
  },
};

export const Empty: Story = {
  parameters: {
    msw: {
      handlers: hyperlabEmptyMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("No experiments yet")).toBeInTheDocument();
    await expect(
      canvas.getByText("Create a test, choose who sees it, then turn it on when you are ready."),
    ).toBeInTheDocument();
    await expect(canvas.getAllByRole("link", { name: "New experiment" }).length).toBeGreaterThan(0);
  },
};

export const ReadOnly: Story = {
  args: {
    canWrite: false,
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("link", { name: "Japan checkout headline" }),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("link", { name: "New experiment" })).not.toBeInTheDocument();
  },
};

export const LoadError: Story = {
  parameters: {
    msw: {
      handlers: hyperlabErrorMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("Couldn't load this page. Try again."),
    ).toBeInTheDocument();
  },
};
