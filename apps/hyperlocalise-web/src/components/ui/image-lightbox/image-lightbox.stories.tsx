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

import { ImageLightbox } from "./image-lightbox";

const SCREENSHOT = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="#eef2ff"/><rect x="40" y="40" width="240" height="40" rx="8" fill="#4f46e5"/></svg>',
)}`;

const meta = {
  title: "UI/Image Lightbox",
  component: ImageLightbox,
  tags: ["autodocs"],
  argTypes: {
    title: { control: "text" },
    workspaceBackLabel: { control: "text" },
    trigger: { control: false },
    edit: { control: false },
    sidePanel: { control: false },
    headerActions: { control: false },
  },
  args: {
    alt: "Checkout screen",
    imageUrl: SCREENSHOT,
    title: "Checkout screen",
    trigger: <img alt="" src={SCREENSHOT} className="w-80 rounded-lg" />,
    markers: [{ left: 6, top: 10, width: 38, height: 10 }],
  },
} satisfies Meta<typeof ImageLightbox>;

export default meta;
type Story = StoryObj<typeof meta>;

/** `markers` outline parts of the image, in percent of its size. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    const image = await screen.findByRole("img", { name: "Checkout screen" });
    await waitFor(() => expect(image).toBeVisible());
  },
};
