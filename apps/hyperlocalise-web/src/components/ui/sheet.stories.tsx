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
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { Button } from "./button";
import { Box } from "./layout/box";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./sheet";

type SheetArgs = ComponentProps<typeof Sheet> &
  Pick<ComponentProps<typeof SheetContent>, "size" | "tone" | "showCloseButton">;

const contentProp = { table: { category: "SheetContent" } };

const meta = {
  title: "UI/Sheet",
  component: Sheet,
  subcomponents: { SheetContent, SheetHeader, SheetTitle, SheetDescription, SheetFooter },
  tags: ["autodocs"],
  args: { side: "end", size: "sm", tone: "standard", showCloseButton: true },
  argTypes: {
    side: { control: "inline-radio", options: ["start", "end", "top", "bottom"] },
    size: { ...contentProp, control: "inline-radio", options: ["xs", "sm", "md", "lg", "xl"] },
    tone: { ...contentProp, control: "inline-radio", options: ["standard", "sidebar"] },
    showCloseButton: { ...contentProp, control: "boolean" },
    open: { control: false },
    defaultOpen: { control: false },
    modal: { control: false },
    snapPoint: { control: false },
    defaultSnapPoint: { control: false },
    modalAbove: { control: false },
    physics: { control: false },
    container: { control: false },
    children: { control: false },
  },
} satisfies Meta<SheetArgs>;

export default meta;
type Story = StoryObj<SheetArgs>;

async function open(name: string) {
  await userEvent.click(screen.getByRole("button", { name }));
}

/** Details or settings beside the page, which stays in view behind it. */
export const Default: Story = {
  render: ({ size, tone, showCloseButton, ...sheet }) => (
    <Sheet {...sheet}>
      <SheetTrigger render={<Button variant="outline" />}>Open sheet</SheetTrigger>
      <SheetContent size={size} tone={tone} showCloseButton={showCloseButton}>
        <SheetHeader>
          <SheetTitle>Review settings</SheetTitle>
          <SheetDescription>
            Configure reviewer assignment and provider write-back.
          </SheetDescription>
        </SheetHeader>
        <SheetBody>Automation runs after approval.</SheetBody>
        <SheetFooter>
          <Button>Save changes</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  ),
  play: async () => {
    await open("Open sheet");
    await waitFor(() =>
      expect(screen.getByRole("dialog", { name: "Review settings" })).toBeVisible(),
    );
  },
};

/** Opens on the side where lines end, with its border on the inner edge. */
export const RightToLeft: Story = {
  tags: ["!autodocs"],
  render: Default.render,
  globals: { direction: "rtl" },
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Open sheet" }));
    const sheet = await screen.findByRole("dialog", { name: "Review settings" });
    await waitFor(() => expect(sheet.getBoundingClientRect().left).toBe(0));
    await expect(getComputedStyle(sheet).borderRightWidth).toBe("1px");
    await expect(getComputedStyle(sheet).borderLeftWidth).toBe("0px");
  },
};

function touch(target: Element, type: string, x: number, y: number) {
  const point = new Touch({ identifier: 1, target, clientX: x, clientY: y });
  target.dispatchEvent(
    new TouchEvent(type, {
      bubbles: true,
      cancelable: true,
      changedTouches: [point],
      touches: type === "touchend" ? [] : [point],
    }),
  );
}

async function swipe(target: Element, distance: number) {
  const { x, y } = target.getBoundingClientRect();
  touch(target, "touchstart", x, y);
  for (let step = 1; step <= 10; step += 1) {
    await new Promise(requestAnimationFrame);
    touch(target, "touchmove", x + (distance * step) / 10, y);
  }
  touch(target, "touchend", x + distance, y);
}

const isRtl = () => document.documentElement.dir === "rtl";

/** How far the sheet is from the edge it opens on: the right, or the left in right-to-left. */
function distanceFromEdge(sheet: HTMLElement) {
  const { left, right } = sheet.getBoundingClientRect();
  return Math.round(isRtl() ? left : window.innerWidth - right);
}

function swipeOut(target: Element) {
  return swipe(target, isRtl() ? -250 : 250);
}

/** A finger can push it back off the screen. */
export const SwipeToClose: Story = {
  tags: ["!autodocs"],
  render: Default.render,
  play: async () => {
    await open("Open sheet");
    const sheet = await screen.findByRole("dialog", { name: "Review settings" });
    await waitFor(() => expect(distanceFromEdge(sheet)).toBe(0));
    await swipeOut(screen.getByText("Review settings"));
    await waitFor(() => expect(sheet).not.toBeInTheDocument());
  },
};

/** When the owner refuses to close, a swiped sheet comes back. */
export const RefusesSwipe: Story = {
  tags: ["!autodocs"],
  render: () => (
    <Sheet open onOpenChange={() => undefined}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Saving rates</SheetTitle>
          <SheetDescription>This stays open until it finishes.</SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  ),
  play: async () => {
    const sheet = await screen.findByRole("dialog", { name: "Saving rates" });
    await waitFor(() => expect(distanceFromEdge(sheet)).toBe(0));
    await swipeOut(screen.getByText("Saving rates"));
    await waitFor(() => expect(distanceFromEdge(sheet)).toBe(0));
    await waitFor(() => expect(sheet).toBeVisible());
  },
};

/** The header and footer stay in place while the part between them scrolls. */
export const ScrollingBody: Story = {
  render: () => (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" />}>Show activity</SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Activity</SheetTitle>
          <SheetDescription>Everything that happened to this file.</SheetDescription>
        </SheetHeader>
        <SheetBody>
          {Array.from({ length: 60 }, (_, index) => (
            <p key={index}>Reviewed checkout.step_{index + 1}</p>
          ))}
        </SheetBody>
        <SheetFooter>
          <Button>Download</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  ),
  play: async () => {
    await open("Show activity");
    const last = await screen.findByText("Reviewed checkout.step_60");
    const download = screen.getByRole("button", { name: "Download" });
    // Scrolls on every try, because one that lands while the panel is still opening can be lost.
    await waitFor(async () => {
      last.scrollIntoView();
      await expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        download.getBoundingClientRect().top,
      );
    });
    await expect(download.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
    // The body becomes reachable with the keyboard once it knows that it scrolls.
    await waitFor(() =>
      expect(last.closest('[data-slot="scroll-area-viewport"]')).toHaveAttribute("tabindex", "0"),
    );
  },
};

/** Lines around the body, and a row of actions at the end. A long title stays clear of the close button. */
export const DividedSections: Story = {
  render: () => (
    <Sheet>
      <SheetTrigger render={<Button variant="outline" />}>Edit delivery</SheetTrigger>
      <SheetContent size="lg">
        <SheetHeader divider>
          <SheetTitle>
            Delivery to checkout-production-europe-west-translations-and-screenshots
          </SheetTitle>
          <SheetDescription>Files go here after each release.</SheetDescription>
        </SheetHeader>
        <SheetBody>
          <Box paddingTop="3u">Every file is checked before it is replaced.</Box>
        </SheetBody>
        <SheetFooter divider layout="row">
          <Button variant="outline">Cancel</Button>
          <Button>Save changes</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  ),
  play: async () => {
    await open("Edit delivery");
    const title = await screen.findByRole("heading", { name: /Delivery to checkout/ });
    const close = screen.getByRole("button", { name: "Close" });
    const range = document.createRange();
    range.selectNodeContents(title);
    const text = range.getBoundingClientRect();
    const button = close.getBoundingClientRect();
    await expect(isRtl() ? text.left - button.right : button.left - text.right).toBeGreaterThan(0);
  },
};

/** `side="bottom"` for phones. Always full width, and never taller than most of the screen. */
export const FromTheBottom: Story = {
  render: () => (
    <Sheet side="bottom">
      <SheetTrigger render={<Button variant="outline" />}>Needs attention</SheetTrigger>
      <SheetContent scroll="content">
        <SheetHeader>
          <SheetTitle>Needs attention</SheetTitle>
        </SheetHeader>
        <Box paddingX="3u" paddingBottom="3u">
          {Array.from({ length: 60 }, (_, index) => (
            <p key={index}>Review checkout.step_{index + 1}</p>
          ))}
        </Box>
      </SheetContent>
    </Sheet>
  ),
  play: async () => {
    await open("Needs attention");
    const sheet = await screen.findByRole("dialog", { name: "Needs attention" });
    await waitFor(() => expect(sheet.offsetWidth).toBe(document.documentElement.clientWidth));
    await expect(sheet.offsetHeight).toBeLessThanOrEqual(window.innerHeight * 0.85 + 1);
  },
};
