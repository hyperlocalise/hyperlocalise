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
import { useRef } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, screen, waitFor } from "storybook/test";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog";
import { Button } from "./button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./dialog";
import { Popover, PopoverContent, PopoverTrigger } from "./popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

const meta = {
  title: "UI/Dialog",
  component: Dialog,
} satisfies Meta<typeof Dialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <Dialog defaultOpen>
      <DialogTrigger render={<Button />}>Open dialog</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create localization job</DialogTitle>
          <DialogDescription>
            Choose source files and target locales before assigning reviewers.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter showCloseButton>
          <Button>Create job</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
  play: async () => {
    const text = await screen.findByText("Create localization job");
    await waitFor(() => expect(text).toBeVisible());
  },
};

export const NestedOverlays: Story = {
  render: function NestedOverlaysStory() {
    const portalContainer = useRef<HTMLDivElement>(null);

    return (
      <div className="dark" ref={portalContainer}>
        <Dialog>
          <DialogTrigger render={<Button />}>Open theme-pinned dialog</DialogTrigger>
          <DialogContent portalContainer={portalContainer}>
            <DialogHeader>
              <DialogTitle>Review translations</DialogTitle>
              <DialogDescription>Choose a locale before publishing.</DialogDescription>
            </DialogHeader>
            <Select defaultValue="de">
              <SelectTrigger aria-label="Locale">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="de">German</SelectItem>
                <SelectItem value="nl">Dutch</SelectItem>
              </SelectContent>
            </Select>
            <Popover>
              <PopoverTrigger render={<Button variant="outline" />}>Review status</PopoverTrigger>
              <PopoverContent>All strings have been reviewed.</PopoverContent>
            </Popover>
            <AlertDialog>
              <AlertDialogTrigger render={<Button />}>Publish</AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogTitle>Publish translations?</AlertDialogTitle>
                <AlertDialogDescription>
                  Reviewed strings will become available.
                </AlertDialogDescription>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
              </AlertDialogContent>
            </AlertDialog>
          </DialogContent>
        </Dialog>
      </div>
    );
  },
};

export const ScrollingBody: Story = {
  render: () => (
    <Dialog defaultOpen>
      <DialogContent size="lg" scroll="body">
        <DialogHeader>
          <DialogTitle>Review strings</DialogTitle>
          <DialogDescription>The header and footer stay in place.</DialogDescription>
        </DialogHeader>
        <DialogBody aria-label="Strings" role="region" tabIndex={0}>
          {Array.from({ length: 60 }, (_, index) => (
            <p key={index} className="border-b py-2">
              checkout.step_{index + 1}
            </p>
          ))}
        </DialogBody>
        <DialogFooter>
          <Button>Approve</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
  play: async () => {
    const body = await screen.findByRole("region", { name: "Strings" });
    await expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
    const dialog = await screen.findByRole("dialog");
    await expect(dialog.getBoundingClientRect().height).toBeLessThanOrEqual(window.innerHeight);
    const approve = await screen.findByRole("button", { name: "Approve" });
    await expect(approve.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  },
};
