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
import { expect, waitFor } from "storybook/test";

import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "./carousel";

const meta = {
  title: "UI/Carousel",
  component: Carousel,
  subcomponents: { CarouselContent, CarouselItem, CarouselPrevious, CarouselNext },
  tags: ["autodocs"],
  args: { orientation: "horizontal", scrollOnWheel: false },
  argTypes: {
    orientation: { control: false },
    opts: { control: false },
    plugins: { control: false },
    children: { control: false },
  },
} satisfies Meta<typeof Carousel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The buttons sit outside the slides, so leave room for them at the sides. */
export const Default: Story = {
  render: (args) => (
    <div className="max-w-md px-12">
      <Carousel {...args}>
        <CarouselContent>
          {["Source strings", "Machine translation", "Reviewer approval"].map((item) => (
            <CarouselItem key={item}>
              <div className="flex h-40 items-center justify-center rounded-2xl bg-muted font-medium">
                {item}
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious />
        <CarouselNext />
      </Carousel>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Source strings")).toBeInTheDocument();
  },
};

export const RightToLeft: Story = {
  tags: ["!autodocs"],
  render: Default.render,
  globals: { direction: "rtl" },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const viewport = canvasElement.querySelector('[data-slot="carousel-content"]')!;
    const isShown = (text: string) => {
      const slide = canvas.getByText(text).getBoundingClientRect();
      const view = viewport.getBoundingClientRect();
      return slide.left >= view.left - 1 && slide.right <= view.right + 1;
    };
    await waitFor(() => expect(isShown("Source strings")).toBe(true));
    await userEvent.click(canvas.getByRole("button", { name: "Next slide" }));
    await waitFor(() => expect(isShown("Machine translation")).toBe(true));
    // Left is forward in right-to-left text.
    await userEvent.keyboard("{ArrowLeft}");
    await waitFor(() => expect(isShown("Reviewer approval")).toBe(true));
  },
};
