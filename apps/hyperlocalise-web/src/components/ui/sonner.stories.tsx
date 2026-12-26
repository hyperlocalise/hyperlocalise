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
import { Row } from "./layout/row";
import { Toaster } from "./sonner";

const meta = {
  title: "UI/Sonner",
  component: Toaster,
  tags: ["autodocs"],
  // The app and Storybook already show one, with these settings.
  parameters: { controls: { disable: true } },
} satisfies Meta<typeof Toaster>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Call `toast.success`, `info`, `warning` or `error` from anywhere. The title says what happened, and
 * an error offers a way to try again.
 */
export const Default: Story = {
  render: () => (
    <Row spacing="1u" wrap="wrap">
      <Button
        onClick={() =>
          toast.success("Provider sync complete", { description: "New source strings are in." })
        }
      >
        Success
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
            action: { label: "Try again", onClick: () => toast.success("Write-back complete") },
          })
        }
      >
        Error
      </Button>
    </Row>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Error" }));
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText("Write-back complete")).toBeVisible());
  },
};

/** One toast that changes while a dialog opens over it and closes again stays on top. */
export const UpdatesAcrossADialog: Story = {
  tags: ["!autodocs"],
  render: function UpdatesAcrossADialogStory() {
    const [open, setOpen] = useState(false);
    return (
      <>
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
      </>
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
