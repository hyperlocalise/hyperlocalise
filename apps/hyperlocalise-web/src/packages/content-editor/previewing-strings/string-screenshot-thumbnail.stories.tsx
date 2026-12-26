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
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { stringScreenshotsFixture } from "./string-screenshot.fixture";
import { StringScreenshotThumbnail } from "./string-screenshot-thumbnail";

const meta = {
  title: "Content Editor/String screenshot",
  component: StringScreenshotThumbnail,
  args: { screenshot: stringScreenshotsFixture.pay, inTabOrder: true },
  decorators: [
    (Story) => (
      // A row gives the picture its place, here a Comfortable one.
      <div className="relative m-8 h-12 w-18">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof StringScreenshotThumbnail>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Moved in on the string. Resting on it shows the whole picture, and a click opens it. */
export const OnTheString: Story = {
  play: async ({ canvas, step }) => {
    const thumbnail = canvas.getByRole("button", {
      name: "Open screenshot: Checkout, before paying",
    });

    await step("Rest on it", async () => {
      await userEvent.hover(thumbnail);
      const more = await screen.findByText("+2 more screenshots");
      await waitFor(() => expect(more).toBeVisible());
      await userEvent.unhover(thumbnail);
      await waitFor(() => expect(screen.queryByText("+2 more screenshots")).toBeNull());
    });

    await step("Open it, and close it with Escape", async () => {
      await userEvent.click(thumbnail);
      const viewer = await screen.findByRole("dialog", { name: "Checkout, before paying" });
      await waitFor(() => expect(viewer).toBeVisible());
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await expect(thumbnail).toHaveFocus();
    });
  },
};

/** The whole page from its top, when nobody marked where the string is. */
export const PlaceNotKnown: Story = {
  args: { screenshot: stringScreenshotsFixture.somewhere },
};

/** A picture without a name still says what the button does. */
export const WithoutName: Story = {
  args: { screenshot: { ...stringScreenshotsFixture.title, name: null } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Open screenshot" })).toBeVisible();
  },
};

/** A picture that can't be loaded leaves its place empty. */
export const CannotLoad: Story = {
  args: { screenshot: { ...stringScreenshotsFixture.title, imageUrl: "data:image/png,broken" } },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.queryByRole("button")).toBeNull());
  },
};
