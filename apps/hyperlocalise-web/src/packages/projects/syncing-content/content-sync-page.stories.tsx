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

import { ContentSyncPage } from "./content-sync-page";
import { connections, contentfulSync, contentSync, unusualRuns } from "./content-sync.fixture";

const meta = {
  title: "Packages/Projects/Syncing content/Content Sync Page",
  component: ContentSyncPage,
  parameters: { layout: "padded" },
  args: {
    contentSync,
    isLoading: false,
    loadError: null,
    connections: { data: connections, isLoaded: true, isPrevious: false, isError: false },
    draft: null,
    canManage: true,
    backLink: <a href="#sync" />,
    renderIntegrationsLink: (props) => <a href="#integrations" {...props} />,
    onDraftChange: fn(),
    onRetry: fn(),
    onReload: fn(async () => {}),
    onSave: fn(async () => {}),
    onSyncNow: fn(async () => {}),
    onRemove: fn(async () => {}),
  },
} satisfies Meta<typeof ContentSyncPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Sync now" }));
    await expect(args.onSyncNow).toHaveBeenCalled();
    await waitFor(() => expect(args.onReload).toHaveBeenCalled());
  },
};

/** The app keeps what people change, so a story does too. */
export const Edited: Story = {
  render: function Render(args) {
    const [draft, setDraft] = useState(args.draft);
    return <ContentSyncPage {...args} draft={draft} onDraftChange={setDraft} />;
  },
  play: async ({ args, canvas, userEvent }) => {
    const branch = canvas.getByRole("textbox", { name: "Branch" });
    await userEvent.clear(branch);
    await userEvent.type(branch, "main");
    await expect(canvas.getByRole("button", { name: "Sync now" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: /^Save/ }));
    await expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ branch: "main" }));
    await expect(await canvas.findByText("Saved")).toBeInTheDocument();
  },
};

/** The token can read this repository but not send translations back to it. */
export const PullOnly: Story = {
  args: {
    contentSync: {
      ...contentSync,
      sync: {
        ...contentSync.sync,
        syncConfig: {
          ...contentSync.sync.syncConfig,
          connectionId: "43",
          resourceKey: "acme/web",
        },
      },
    },
  },
};

/** What each of the last runs did, in full. */
export const EveryResult: Story = {
  args: { contentSync: { ...contentSync, runs: unusualRuns } },
};

/** Contentful has no branch or language files, and its runs count entries. */
export const Contentful: Story = {
  args: { contentSync: contentfulSync },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("textbox", { name: "Branch" })).not.toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Content types: Landing page, Blog post" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("checkbox", { name: "Run each time someone publishes an entry" }),
    ).toBeChecked();
    await expect(canvas.getByText("On publish")).toBeInTheDocument();
    await expect(canvas.getByText("Translations sent to 18 entries as drafts")).toBeInTheDocument();
    await expect(canvas.getByText("Kept 2 translations written in Contentful")).toBeInTheDocument();
  },
};

export const NoRuns: Story = { args: { contentSync: { ...contentSync, runs: [] } } };

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = { args: { contentSync: undefined, isLoading: true } };

export const LoadFailed: Story = {
  args: { contentSync: undefined, loadError: "Couldn't load the content sync" },
};
