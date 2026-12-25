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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { Text } from "@/components/ui/typography";

import { ContentEditorLinkedQueriesDialog } from "./linked-queries-dialog";
import { ContentEditorNoQueries, ContentEditorQueriesPanel } from "./queries-panel";

const picker = {
  open: false,
  onOpenChange: fn(),
  search: "",
  onSearchChange: fn(),
  queries: [
    {
      id: "query_3",
      title: "Checkout pay button too long",
      status: "open",
      translationKeyId: "key_2",
      key: "checkout.pay.button",
    },
    { id: "query_4", title: "Hero headline length check", status: "resolved" },
  ],
  isLoading: false,
  failed: false,
  onRetry: fn(),
};

const meta = {
  title: "Packages/Content editor/Linking queries",
  component: ContentEditorLinkedQueriesDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    canLink: true,
    queries: [
      {
        id: "query_1",
        identifier: "WEB-1284",
        title: "Context needed: home.cta.save",
        status: "open",
        assignee: "Aleksandra Wiśniewska-Kowalczyk",
        assigneeUserId: "user_aleksandra",
      },
      {
        id: "query_2",
        identifier: "WEB-7",
        title: "Source wording feels ambiguous",
        status: "in_progress",
      },
    ],
    onRetry: fn(),
    queryHref: (id) => `#${id}`,
    isUnlinked: () => false,
    markOf: () => null,
    onCreate: fn(),
    onLink: fn(),
    onUnlink: fn(),
    picker,
  },
} satisfies Meta<typeof ContentEditorLinkedQueriesDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LinkedQueries: Story = {
  play: async ({ args }) => {
    const [unlink] = await screen.findAllByRole("button", { name: "Unlink" });
    await waitFor(() => expect(unlink).toBeVisible());
    await userEvent.click(unlink!);
    await expect(args.onUnlink).toHaveBeenCalledWith("query_1");
  },
};

export const LinkingAnother: Story = {
  args: { picker: { ...picker, open: true } },
  play: async ({ args }) => {
    const option = await screen.findByRole("option", { name: /Checkout pay button too long/ });
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await expect(args.onLink).toHaveBeenCalledWith("query_3");
  },
};

/** Strings of a connected product can have queries made from them, but not linked. */
export const CannotLink: Story = { args: { canLink: false, queries: [] } };

export const NoneLinked: Story = { args: { queries: [] } };

export const CouldNotLoad: Story = { args: { queries: [], failed: true } };

const panelActions = { onCreate: fn(), onClose: fn() };

export const PanelWithoutQueries: Story = {
  render: () => (
    <ContentEditorQueriesPanel available {...panelActions}>
      <ContentEditorNoQueries sourceText="Save changes" />
    </ContentEditorQueriesPanel>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "New query" }));
    await expect(panelActions.onCreate).toHaveBeenCalled();
  },
};

/** The panel for a string that queries can't be linked to. */
export const PanelNotAvailable: Story = {
  render: () => (
    <ContentEditorQueriesPanel available={false} {...panelActions}>
      <Text>Not shown</Text>
    </ContentEditorQueriesPanel>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("Not shown")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "New query" })).not.toBeInTheDocument();
  },
};
