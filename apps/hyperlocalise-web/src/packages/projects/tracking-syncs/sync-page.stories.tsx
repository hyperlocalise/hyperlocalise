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
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import type { ContentSource } from "./content-source";
import { busyProject, emptyProject, unusualProject } from "./sources.fixture";
import { SyncPage } from "./sync-page";

const meta = {
  title: "Packages/Projects/Tracking syncs/Sync Page",
  component: SyncPage,
  parameters: { layout: "padded" },
  args: {
    project: busyProject,
    onRetry: fn(),
    canManage: true,
    canManageWorkspace: true,
    links: {
      source: (source) => <a href={`#${source.setUpIn}-${source.targetId}`} />,
      newAutomation: <a href="#new-automation" />,
      integrations: <a href="#integrations" />,
      files: <a href="#files" />,
    },
    onAddRepositorySync: fn(),
    onSyncNow: fn<(source: ContentSource) => Promise<void>>(async () => undefined),
  },
} satisfies Meta<typeof SyncPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One project that takes content from many places. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1, name: "Sync" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "acme/ios-app" })).toHaveAttribute(
      "href",
      "#github_integration-ios",
    );
    await expect(canvas.getByRole("link", { name: "See why: acme/legal" })).toBeVisible();
    await expect(canvas.getByText("2 files skipped")).toBeVisible();
    await expect(canvas.getByText("Sign-in expired")).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: "Reconnect: Help center articles" }),
    ).toHaveAttribute("href", "#integrations");
    await expect(canvas.getByText("Files page, 4 people")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Sync now: acme/storefront" }));
    await expect(args.onSyncNow).toHaveBeenCalledWith(
      expect.objectContaining({ name: "acme/storefront" }),
    );
  },
};

/** The ways to add content. A project can have several repository syncs. */
export const AddContent: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add content" }));
    const menu = await within(document.body).findByRole("menu");
    await waitFor(() => expect(menu).toBeVisible());
    await expect(within(menu).getAllByRole("menuitem")).toHaveLength(3);
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: /Repository or connected service/ }),
    );
    await expect(args.onAddRepositorySync).toHaveBeenCalled();
  },
};

/** Long names, unknown folders and every other origin. */
export const Unusual: Story = { args: { project: unusualProject } };

export const SyncNowFails: Story = {
  args: {
    onSyncNow: fn(async () => {
      throw new Error("A sync is already running");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Sync now: acme/storefront" }));
    await expect(await canvas.findByText("Couldn't start the sync")).toBeVisible();
  },
};

/** A translator sees where the content comes from, and can't change it. */
export const ReadOnly: Story = {
  args: {
    canManage: false,
    canManageWorkspace: false,
    project: {
      ...busyProject,
      sources: busyProject.sources.filter((source) => source.setUpIn === "sync"),
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: /^(Add content|Sync now)/ })).toBeNull();
    await expect(canvas.queryByRole("link", { name: /Reconnect/ })).toBeNull();
    await expect(canvas.getByText("Ask an admin")).toBeVisible();
    await expect(canvas.getByText(/Admins and localization managers/)).toBeVisible();
  },
};

export const NothingYet: Story = { args: { project: emptyProject } };

export const Loading: Story = { args: { project: null } };

export const LoadFails: Story = { args: { project: null, loadFailed: true } };
