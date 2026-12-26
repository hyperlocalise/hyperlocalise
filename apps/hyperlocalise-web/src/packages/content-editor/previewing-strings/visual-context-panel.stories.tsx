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
import { expect, fn } from "storybook/test";

import {
  ContentEditorVisualContextAddRow,
  ContentEditorVisualContextPanel,
} from "./visual-context-panel";

const picture = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="#ddd"/><rect x="300" y="210" width="200" height="60" rx="12" fill="#57a"/></svg>',
)}`;

const meta = {
  title: "Content Editor/Visual context",
  component: ContentEditorVisualContextPanel,
  decorators: [
    (Story) => (
      <div className="w-77 bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
  args: {
    showPanel: true,
    visualContext: {
      screenshots: [
        {
          id: "screenshot-1",
          name: "Checkout, the last step before a customer pays for the order",
          imageUrl: picture,
          width: 800,
          height: 500,
          markers: [],
        },
      ],
    },
  },
} satisfies Meta<typeof ContentEditorVisualContextPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Screenshot: Story = {};

export const CanUpload: Story = {
  args: {
    canUpload: true,
    onUpload: fn(),
    renderEditTagsLink: ({ screenshotId, ...link }) => <a href={`#${screenshotId}`} {...link} />,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Edit tags" })).toHaveAttribute(
      "href",
      "#screenshot-1",
    );
  },
};

export const Empty: Story = { args: { visualContext: undefined } };

export const Loading: Story = { args: { visualContext: undefined, isLoading: true } };

/** The one-line way to add a first screenshot. */
export const AddRow: Story = {
  render: () => <ContentEditorVisualContextAddRow onUpload={fn()} />,
};
