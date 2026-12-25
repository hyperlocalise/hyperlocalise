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
import { expect, fn, screen } from "storybook/test";

import { cdnDestinationsFixture, usedDistributionsFixture } from "./destinations.fixture";
import { StoragePageView } from "./storage-page-view";

const destination = cdnDestinationsFixture[0]!;

const meta = {
  title: "Packages/Workspace/Connecting storage/Storage page",
  component: StoragePageView,
  parameters: { layout: "padded" },
  args: {
    destinations: [
      destination,
      {
        ...destination,
        id: "dest_2",
        name: "Storefront, checkout and returns for every market in Europe",
        bucket: "northwind-storefront-checkout-returns-production",
        validationStatus: "invalid",
        validationMessage: "access_denied",
        activeDistributionCount: 3,
        revokedDistributionCount: 1,
      },
    ],
    isPending: false,
    isError: false,
    selectedId: null,
    canManage: true,
    addProvider: null,
    usage: {
      data: { distributions: usedDistributionsFixture, leftoverLocationCount: 0 },
      isPending: false,
      isFetching: false,
      isError: false,
      onReload: fn(),
    },
    renderIntegrationsLink: (props) => <a {...props} href="#integrations" />,
    renderListLink: (props) => <a {...props} href="#storage" />,
    renderDestinationLink: (id, props) => <a {...props} href={`#${id}`} />,
    renderDistributionLink: ({ id }, props) => <a {...props} href={`#${id}`} />,
    onRetry: fn(),
    onReload: fn(async () => {}),
    onAdd: fn(async () => ({ id: "dest_3" })),
    onAddClosed: fn(),
    onUpdate: fn(async () => {}),
    onTest: fn(async () => {}),
    onRemove: fn(async () => {}),
    onShowList: fn(),
  },
} satisfies Meta<typeof StoragePageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Destinations: Story = {};

/** It can't be removed yet, so it says which distributions have to move first. */
export const StillInUse: Story = {
  args: { selectedId: "dest_2" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "See what uses it" }));
    await expect(await screen.findByRole("dialog")).toHaveTextContent("Kiosk");
  },
};

export const ConnectionWorks: Story = {
  args: { selectedId: destination.id },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Test connection" }));
    await expect(await screen.findByText("Temporary object deleted")).toBeInTheDocument();
  },
};

export const SelectOnly: Story = { args: { canManage: false } };

export const Empty: Story = { args: { destinations: [] } };

export const NotFound: Story = { args: { selectedId: "gone" } };
