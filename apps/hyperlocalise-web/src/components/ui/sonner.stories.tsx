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
import { toast } from "sonner";
import { useState } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { Button } from "./button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./dialog";
import { Toaster } from "./sonner";

const meta = {
  title: "UI/Sonner",
  component: Toaster,
} satisfies Meta<typeof Toaster>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex flex-wrap gap-3 p-6">
      <Button
        onClick={() =>
          toast.success("Provider sync complete", { description: "New source strings are in." })
        }
      >
        Show toast
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.info("186 strings ready for review", { description: "Open the job to start." })
        }
      >
        Info
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.warning("Glossary entries need review", { description: "3 terms are still draft." })
        }
      >
        Warning
      </Button>
      <Button
        variant="destructive"
        onClick={() =>
          toast.error("Write-back failed", {
            description: "The provider rejected the file.",
            action: { label: "Retry", onClick: () => toast.success("Write-back complete") },
          })
        }
      >
        Error
      </Button>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Show toast")).toBeInTheDocument();
  },
};

/** One toast that changes while a dialog opens over it and closes again stays on top. */
export const UpdatesAcrossADialog: Story = {
  render: function UpdatesAcrossADialogStory() {
    const [open, setOpen] = useState(false);
    return (
      <div className="p-6">
        <Button
          onClick={() => {
            toast.loading("Syncing strings", { id: "sync" });
            setOpen(true);
          }}
        >
          Sync
        </Button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent>
            <DialogTitle>Sync settings</DialogTitle>
            <DialogDescription>Choose what to bring in.</DialogDescription>
            <Button onClick={() => toast.loading("Syncing 40 strings", { id: "sync" })}>
              Update
            </Button>
            <Button
              onClick={() => {
                setOpen(false);
                toast.success("Strings synced", {
                  id: "sync",
                  action: { label: "View", onClick: () => toast.dismiss("sync") },
                });
              }}
            >
              Finish
            </Button>
          </DialogContent>
        </Dialog>
      </div>
    );
  },
  play: async ({ canvas }) => {
    const expectOnTop = async (name: string) => {
      const text = await screen.findByText(name);
      await waitFor(() => {
        const box = text.getBoundingClientRect();
        const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return expect(text.closest("[data-sonner-toast]")?.contains(top)).toBe(true);
      });
    };
    await userEvent.click(canvas.getByRole("button", { name: "Sync" }));
    await expectOnTop("Syncing strings");
    await userEvent.click(await screen.findByRole("button", { name: "Update" }));
    await expectOnTop("Syncing 40 strings");
    await userEvent.click(screen.getByRole("button", { name: "Finish" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await expectOnTop("Strings synced");
    await userEvent.click(screen.getByRole("button", { name: "View" }));
    await waitFor(() => expect(screen.queryByText("Strings synced")).not.toBeInTheDocument());
  },
};
