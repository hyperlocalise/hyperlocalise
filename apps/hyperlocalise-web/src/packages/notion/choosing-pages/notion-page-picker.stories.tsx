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
import { useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor } from "storybook/test";

import {
  NotionPageList,
  NotionPagePicker,
  UntitledNotionPage,
  type ChosenNotionPage,
} from "./notion-page-picker";

const found: ComponentProps<typeof NotionPagePicker>["found"] = {
  pages: [
    { id: "help", title: "Help center", icon: "📚", lastEditedAt: "2026-10-10T00:00:00Z" },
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

function PickerStory(props: ComponentProps<typeof NotionPagePicker>) {
  const [chosen, setChosen] = useState<ChosenNotionPage[]>(props.chosen);
  return (
    <NotionPagePicker
      {...props}
      chosen={chosen}
      onToggle={(page, checked) => {
        props.onToggle(page, checked);
        setChosen((current) => [
          ...current.filter(({ id }) => id !== page.id),
          ...(checked ? [page] : []),
        ]);
      }}
    />
  );
}

const meta = {
  title: "Packages/Notion/Choosing pages",
  component: NotionPagePicker,
  render: (props) => <PickerStory {...props} />,
  parameters: { layout: "padded" },
  args: {
    connection: "connected",
    found,
    label: "Pages",
    chosen: [],
    onSearchChange: fn(),
    onToggle: fn(),
    integrationsLink: <a href="#integrations">Integrations</a>,
  },
} satisfies Meta<typeof NotionPagePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("checkbox", { name: /Help center/ }));
    await expect(canvas.getByRole("checkbox", { name: /Help center/ })).toBeChecked();
    await userEvent.type(canvas.getByRole("searchbox"), "help");
    await waitFor(() => expect(args.onSearchChange).toHaveBeenLastCalledWith("help"));
  },
};

export const NoDatabases: Story = { args: { kind: "database", found: { ...found, pages: [] } } };

export const Loading: Story = { args: { found: { ...found, pages: [], loading: true } } };

export const LoadFailed: Story = { args: { found: { ...found, pages: [], loadFailed: true } } };

export const ConnectionExpired: Story = { args: { connection: "expired" } };

/** Without a search, for pages that are known already. */
export const ListOnly: Story = {
  render: () => (
    <NotionPageList
      label="Subpages"
      pages={found.pages}
      chosen={found.pages.slice(0, 1)}
      disabled={false}
      onToggle={fn()}
    />
  ),
};

/** Stands in for the title of a page that has none. */
export const Untitled: Story = { render: () => <UntitledNotionPage /> };
