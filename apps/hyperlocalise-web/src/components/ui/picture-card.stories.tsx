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
import { expect, fn, userEvent, within } from "storybook/test";

import { Checkbox } from "./checkbox";
import { FileKindIcon } from "./file-kind-icon";
import { Box } from "./layout/box";
import { PictureCard, PictureCardSkeleton, PictureFrame, PictureGrid } from "./picture-card";
import { Text } from "./typography";

/** A plain picture of this size, so the story needs no file. */
function sample(width: number, height: number, color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${color}"/><rect x="10%" y="10%" width="50%" height="8%" fill="white"/><rect x="10%" y="24%" width="80%" height="4%" fill="white" opacity=".6"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const WIDE = sample(1280, 800, "#0f766e");
const TALL = sample(390, 844, "#4f46e5");

const title = (name: string) => (
  <Text lineClamp={1} size="small" weight="medium">
    {name}
  </Text>
);

const meta = {
  title: "UI/PictureCard",
  component: PictureCard,
  tags: ["autodocs"],
  args: {
    picture: { src: WIDE },
    openLabel: "Open Checkout",
    onOpen: fn(),
    icon: <FileKindIcon path="checkout.png" />,
    title: title("Checkout"),
    children: <Text size="small">12 strings</Text>,
  },
  render: (args) => (
    <PictureGrid>
      <PictureCard {...args} />
    </PictureGrid>
  ),
} satisfies Meta<typeof PictureCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The whole picture opens the item. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Open Checkout" }));
    await expect(args.onOpen).toHaveBeenCalledOnce();
  },
};

/** Tall pictures show whole, a video has a play mark, and a picture may be missing. */
export const Kinds: Story = {
  render: () => (
    <PictureGrid>
      <PictureCard
        picture={{ src: TALL, width: 390, height: 844 }}
        openLabel="Open Cart on a phone"
        onOpen={fn()}
        icon={<FileKindIcon path="cart.png" />}
        title={title("Cart on a phone")}
      />
      <PictureCard
        picture={{ src: WIDE, isVideo: true, badge: "0:42" }}
        openLabel="Open Tour"
        onOpen={fn()}
        icon={<FileKindIcon path="tour.mp4" />}
        title={title("Tour")}
      />
      <PictureCard
        picture={{ src: null }}
        openLabel="Open Receipt"
        onOpen={fn()}
        icon={<FileKindIcon path="receipt.html" />}
        title={title("Receipt")}
      />
    </PictureGrid>
  ),
};

/** The ring says that a card is selected, or that its details are open beside the list. */
export const Selected: Story = {
  args: { isSelected: true, checkbox: <Checkbox checked aria-label="Select Checkout" /> },
};

export const Loading: Story = {
  render: () => (
    <PictureGrid busy>
      <PictureCardSkeleton />
      <PictureCardSkeleton />
      <PictureCardSkeleton />
    </PictureGrid>
  ),
};

/** The same picture alone, such as at the top of a side panel. */
export const Frame: Story = {
  render: () => (
    <Box maxWidth="form">
      <PictureFrame src={WIDE} openLabel="Open Checkout" onOpen={fn()} />
    </Box>
  ),
};
