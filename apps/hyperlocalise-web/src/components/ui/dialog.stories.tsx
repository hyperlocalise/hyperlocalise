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
import { FolderOpenIcon } from "@phosphor-icons/react";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { toast } from "sonner";
import { expect, screen, userEvent, waitFor } from "storybook/test";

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
import { Input } from "./input";
import { Box } from "./layout/box";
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
    const [container, setContainer] = useState<HTMLDivElement | null>(null);

    return (
      <div className="dark" ref={setContainer}>
        <Dialog container={container}>
          <DialogTrigger render={<Button />}>Open theme-pinned dialog</DialogTrigger>
          <DialogContent>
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
  play: async () => {
    const trigger = screen.getByRole("button", { name: "Open theme-pinned dialog" });
    await userEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Review translations" });
    await expect(dialog.closest(".dark")).not.toBeNull();

    // Escape closes one layer at a time, and focus goes back to what opened it.
    const status = screen.getByRole("button", { name: "Review status" });
    await userEvent.click(status);
    await waitFor(() => expect(screen.getByText("All strings have been reviewed.")).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByText("All strings have been reviewed.")).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(status).toHaveFocus());

    const publish = screen.getByRole("button", { name: "Publish" });
    await userEvent.click(publish);
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await waitFor(() => expect(publish).toHaveFocus());

    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  },
};

/** Toasts stay above an open dialog, and using one doesn't close the dialog. */
export const WithToast: Story = {
  render: function WithToastStory() {
    const [undone, setUndone] = useState(false);
    return (
      <Dialog defaultOpen>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit glossary</DialogTitle>
            <DialogDescription>{undone ? "Change undone." : "Changes save."}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              onClick={() =>
                toast.success("Term saved", {
                  action: { label: "Undo", onClick: () => setUndone(true) },
                })
              }
            >
              Save term
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Save term" }));
    const undo = await screen.findByRole("button", { name: "Undo" });
    await waitFor(() => {
      const box = undo.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return expect(undo.contains(top)).toBe(true);
    });
    await userEvent.click(undo);
    await waitFor(() => expect(screen.getByText("Change undone.")).toBeVisible());
    await waitFor(() =>
      expect(screen.getByRole("dialog", { name: "Edit glossary" })).toBeVisible(),
    );
  },
};

/** Refusing to close keeps the dialog open, for forms with unsaved changes. */
export const UnsavedChanges: Story = {
  render: function UnsavedChangesStory() {
    const [asked, setAsked] = useState(false);
    return (
      <Dialog open onOpenChange={() => setAsked(true)}>
        <DialogContent>
          <DialogTitle>Edit issue</DialogTitle>
          <DialogDescription>{asked ? "Discard your changes?" : "Unsaved."}</DialogDescription>
          <Input aria-label="Title" defaultValue="Wrong plural" autoFocus />
        </DialogContent>
      </Dialog>
    );
  },
  play: async () => {
    const title = await screen.findByRole("textbox", { name: "Title" });
    await waitFor(() => expect(title).toHaveFocus());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByText("Discard your changes?")).toBeVisible());
    await waitFor(() => expect(screen.getByRole("dialog", { name: "Edit issue" })).toBeVisible());
    await expect(title).toHaveFocus();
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
        <DialogBody aria-label="Strings" role="region">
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
    const viewport = body.closest<HTMLElement>("[data-slot=scroll-area-viewport]");
    await waitFor(() => expect(viewport).toHaveAttribute("data-overflow-y"));
    // Nothing in the list takes focus, so the area itself does and arrow keys scroll it.
    await expect(viewport).toHaveAttribute("tabindex", "0");
    const dialog = await screen.findByRole("dialog");
    await expect(dialog.getBoundingClientRect().height).toBeLessThanOrEqual(window.innerHeight);
    const approve = await screen.findByRole("button", { name: "Approve" });
    await expect(approve.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
  },
};

/** The whole panel scrolls, the close button with it. */
export const ScrollingContent: Story = {
  render: () => (
    <Dialog defaultOpen>
      <DialogContent size="lg" scroll="content">
        <DialogHeader>
          <DialogTitle>Release notes</DialogTitle>
          <DialogDescription>Everything here moves together.</DialogDescription>
        </DialogHeader>
        {Array.from({ length: 60 }, (_, index) => (
          <p key={index}>checkout.step_{index + 1}</p>
        ))}
        <DialogFooter>
          <Button>Publish</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
  play: async () => {
    const dialog = await screen.findByRole("dialog");
    await expect(dialog.getBoundingClientRect().height).toBeLessThanOrEqual(window.innerHeight);
    const publish = await screen.findByRole("button", { name: "Publish" });
    publish.scrollIntoView();
    await waitFor(() =>
      expect(publish.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight),
    );
  },
};

/** A form with its own scrolling body: the header and footer bring their own padding. */
export const Sections: Story = {
  render: () => (
    <Dialog defaultOpen>
      <DialogContent size="lg" scroll="body" height="tall" padding="0" spacing="0">
        <DialogHeader inset="standard" divider>
          <DialogTitle icon={<FolderOpenIcon aria-hidden />}>
            Choose {"a_very_long_file_name_without_a_break_".repeat(4)}
          </DialogTitle>
          <DialogDescription tone="critical">Unsaved changes will be lost.</DialogDescription>
        </DialogHeader>
        <Box flexSize="fill" paddingX="3u" paddingY="2u">
          No files match.
        </Box>
        <DialogFooter inset="standard" divider align="spaceBetween">
          <Button variant="ghost">Reset</Button>
          <Button>Open file</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
  play: async () => {
    const dialog = await screen.findByRole("dialog");
    await expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth);
    const footer = (await screen.findByRole("button", { name: "Open file" })).parentElement!;
    await waitFor(() =>
      expect(
        Math.abs(footer.getBoundingClientRect().bottom - dialog.getBoundingClientRect().bottom),
      ).toBeLessThanOrEqual(1),
    );
  },
};

/** A quick-create form: the title is a quiet label and the actions stay in a row on phones. */
export const Compact: Story = {
  render: () => (
    <Dialog defaultOpen>
      <DialogContent size="xl" padding="0" spacing="0">
        <DialogHeader inset="compact">
          <DialogTitle variant="label">New issue</DialogTitle>
          <DialogDescription visuallyHidden>Describe the issue.</DialogDescription>
        </DialogHeader>
        <Box paddingX="2.5u" paddingBottom="1.5u">
          <Input aria-label="Issue title" />
        </Box>
        <DialogFooter inset="compact" divider layout="row">
          <Button variant="outline">Cancel</Button>
          <Button>Create issue</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
  play: async () => {
    await expect(
      await screen.findByRole("dialog", { name: "New issue", description: "Describe the issue." }),
    ).toBeInTheDocument();
  },
};
