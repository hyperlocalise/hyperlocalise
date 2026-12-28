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
import { expect, screen, waitFor } from "storybook/test";

import { conceptPictureUrl } from "./concept-picture.fixture";
import { ConceptPicture } from "./concept-picture";

const meta = {
  title: "Packages/Glossaries/Showing pictures/Concept picture",
  component: ConceptPicture,
  args: { name: "Bezel", imageUrl: conceptPictureUrl },
  decorators: [
    (Story) => (
      <div className="w-60">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ConceptPicture>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    const viewer = await screen.findByRole("dialog", { name: "Bezel" });
    await waitFor(() => expect(viewer).toBeVisible());
    await userEvent.keyboard("{Escape}");
  },
};

/** Beside a string in the editor. */
export const Small: Story = { args: { size: "small" } };

export const NotLoaded: Story = {
  args: { imageUrl: "data:image/png;base64,broken", fallback: "This picture can't be shown." },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("This picture can't be shown.")).toBeVisible();
  },
};
