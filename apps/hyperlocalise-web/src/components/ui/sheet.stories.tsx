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

import { Button } from "./button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./sheet";

const meta = {
  title: "UI/Sheet",
  component: Sheet,
} satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

function ReviewSettings({ defaultOpen }: { defaultOpen?: boolean }) {
  return (
    <Sheet defaultOpen={defaultOpen}>
      <SheetTrigger render={<Button variant="outline" />}>Open sheet</SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Review settings</SheetTitle>
          <SheetDescription>
            Configure reviewer assignment and provider write-back.
          </SheetDescription>
        </SheetHeader>
        <div className="px-6 text-sm text-muted-foreground">Automation runs after approval.</div>
        <SheetFooter>
          <Button>Save changes</Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

export const Overview: Story = {
  render: () => <ReviewSettings defaultOpen />,
  play: async () => {
    await waitFor(() =>
      expect(screen.getByRole("dialog", { name: "Review settings" })).toBeVisible(),
    );
  },
};

/** Opens on the side where lines end, with its border on the inner edge. */
export const RightToLeft: Story = {
  render: () => <ReviewSettings />,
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
  ...Overview,
  play: async () => {
    const sheet = await screen.findByRole("dialog", { name: "Review settings" });
    await waitFor(() => expect(distanceFromEdge(sheet)).toBe(0));
    await swipeOut(screen.getByText("Review settings"));
    await waitFor(() => expect(sheet).not.toBeInTheDocument());
  },
};

/** When the owner refuses to close, a swiped sheet comes back. */
export const RefusesSwipe: Story = {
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
    await expect(sheet).toBeVisible();
  },
};
