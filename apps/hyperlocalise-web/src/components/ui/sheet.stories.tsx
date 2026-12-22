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

export const Overview: Story = {
  render: () => (
    <Sheet defaultOpen>
      <SheetTrigger render={<Button variant="outline" />}>Open sheet</SheetTrigger>
      <SheetContent side="right">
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
  ),
  play: async () => {
    const text = await screen.findByText("Review settings");
    await waitFor(() => expect(text).toBeVisible());
  },
};

/** `side` names the real edge, so the border stays on the inner side in both directions. */
export const RightToLeft: Story = {
  ...Overview,
  globals: { direction: "rtl" },
  play: async ({ canvasElement }) => {
    const sheet = await waitFor(() => {
      const element = canvasElement.ownerDocument.querySelector('[data-slot="sheet-content"]');
      if (!element) throw new Error("The sheet is not open yet");
      return element;
    });
    await expect(getComputedStyle(sheet).borderLeftWidth).toBe("1px");
    await expect(getComputedStyle(sheet).borderRightWidth).toBe("0px");
  },
};
