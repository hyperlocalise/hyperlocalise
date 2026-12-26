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

import { ContentEditorCompactRowsPrompt } from "./compact-rows-prompt";
import { ContentEditorRowSizeMenu } from "./row-size-menu";

const meta = {
  title: "Packages/Content editor/Choosing row size",
  component: ContentEditorRowSizeMenu,
  args: {
    rowSize: "comfortable",
    onRowSizeChange: fn(),
    textSize: 100,
    onTextSizeChange: fn(),
    oneLine: false,
    onOneLineChange: fn(),
    showSpaces: false,
    onShowSpacesChange: fn(),
    showContextNotes: false,
    onShowContextNotesChange: fn(),
    matchColumn: { shown: true, onChange: fn() },
  },
} satisfies Meta<typeof ContentEditorRowSizeMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button"));
    const compact = await screen.findByRole("menuitemradio", { name: "Compact" });
    await waitFor(() => expect(compact).toBeVisible());
    await userEvent.click(compact);
    await expect(args.onRowSizeChange).toHaveBeenCalledWith("compact");
  },
};

/** The menu stays open, so people can try sizes. */
export const LargerText: Story = {
  args: { textSize: 125 },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button"));
    const size = await screen.findByRole("menuitemradio", { name: "150%" });
    await waitFor(() => expect(size).toBeVisible());
    await userEvent.click(size);
    await expect(args.onTextSizeChange).toHaveBeenCalledWith(150);
    await expect(size).toBeVisible();
  },
};

/** Strings of a connected product have no memory matches, so there is no match column. */
export const WithoutMatchColumn: Story = {
  args: { matchColumn: undefined, oneLine: true, rowSize: "compact" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button"));
    const items = await screen.findAllByRole("menuitemcheckbox");
    await waitFor(() => expect(items[0]).toBeVisible());
    await expect(items).toHaveLength(3);
  },
};

const tryCompact = fn();

/** Shown once to people whose rows are Comfortable. */
export const TryCompactRows: Story = {
  render: () => <ContentEditorCompactRowsPrompt onKeep={fn()} onTry={tryCompact} />,
  play: async ({ canvas }) => {
    const [, tryIt] = canvas.getAllByRole("button");
    await userEvent.click(tryIt);
    await expect(tryCompact).toHaveBeenCalled();
  },
};
