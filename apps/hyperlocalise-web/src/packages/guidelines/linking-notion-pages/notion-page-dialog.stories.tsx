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
import type { ComponentProps } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { NotionPageDialog, type AddedNotionPage } from "./notion-page-dialog";

const found: ComponentProps<typeof NotionPageDialog>["found"] = {
  pages: [
    { id: "tone", title: "Tone of voice", icon: "🗣️", lastEditedAt: "2026-10-10T00:00:00Z" },
    { id: "legal", title: "Legal wording for product pages in Germany, Austria and Switzerland" },
    { id: "untitled", title: "" },
  ],
  loading: false,
  searching: false,
  loadFailed: false,
  onRetry: fn(),
  hasMore: true,
  loadingMore: false,
  onLoadMore: fn(),
};

const meta = {
  title: "Packages/Guidelines/Linking notion pages/Dialog",
  component: NotionPageDialog,
  parameters: { layout: "padded" },
  args: {
    connection: "connected",
    found,
    onSearchChange: fn(),
    integrationsLink: <a href="#integrations">Integrations</a>,
    renderGuidelineLink: ({ guidelineId, ...link }) => <a href={`#${guidelineId}`} {...link} />,
    onAdd: async (pageId: string): Promise<AddedNotionPage> => ({
      guidelineId: `guideline-${pageId}`,
      subpages: [],
    }),
    onClose: fn(),
  },
} satisfies Meta<typeof NotionPageDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("checkbox", { name: /Tone of voice/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1 page" }));
    await waitFor(() => expect(args.onClose).toHaveBeenCalledWith(["guideline-tone"]));
  },
};

/** The pages inside the ones that were added come as a second step. */
export const Subpages: Story = {
  args: {
    onAdd: async (pageId) => ({
      guidelineId: `guideline-${pageId}`,
      subpages: [{ id: "ads", title: "Tone in ads" }],
    }),
  },
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("checkbox", { name: /Tone of voice/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1 page" }));
    await screen.findByRole("checkbox", { name: "Tone in ads" });
    await userEvent.click(screen.getByRole("button", { name: "Continue without subpages" }));
    await expect(args.onClose).toHaveBeenCalledWith(["guideline-tone"]);
  },
};

export const AlreadyAdded: Story = {
  args: {
    onAdd: async () => ({
      problem: { kind: "already-linked", guidelineId: "brand", title: "Our tone" },
    }),
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("checkbox", { name: /Tone of voice/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1 page" }));
    await expect(await screen.findByRole("link", { name: "Our tone" })).toBeInTheDocument();
  },
};

export const Loading: Story = { args: { found: { ...found, pages: [], loading: true } } };

export const LoadFailed: Story = { args: { found: { ...found, pages: [], loadFailed: true } } };

export const NothingFound: Story = { args: { found: { ...found, pages: [] } } };

export const NotConnected: Story = { args: { connection: "missing" } };
