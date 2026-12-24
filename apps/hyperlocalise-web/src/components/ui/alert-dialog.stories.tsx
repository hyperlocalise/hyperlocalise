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
import { ArchiveIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import type { ComponentProps } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { Button } from "./button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog";

type AlertDialogArgs = ComponentProps<typeof AlertDialog> &
  Pick<ComponentProps<typeof AlertDialogContent>, "size">;

const meta = {
  title: "UI/Alert Dialog",
  component: AlertDialog,
  subcomponents: { AlertDialogContent, AlertDialogAction, AlertDialogCancel },
  tags: ["autodocs"],
  args: { size: "default" },
  argTypes: {
    size: {
      table: { category: "AlertDialogContent" },
      control: "inline-radio",
      options: ["sm", "default", "xl"],
    },
    open: { control: false },
    defaultOpen: { control: false },
    container: { control: false },
    children: { control: false },
  },
} satisfies Meta<AlertDialogArgs>;

export default meta;
type Story = StoryObj<AlertDialogArgs>;

async function open(name: string) {
  await userEvent.click(screen.getByRole("button", { name }));
  const dialog = await screen.findByRole("alertdialog");
  await waitFor(() => expect(dialog).toBeVisible());
  return dialog;
}

/** Say what happens and what doesn't. The action repeats the verb of the title. */
export const Default: Story = {
  render: ({ size, ...dialog }) => (
    <AlertDialog {...dialog}>
      <AlertDialogTrigger render={<Button variant="destructive" />}>
        Delete locale
      </AlertDialogTrigger>
      <AlertDialogContent size={size}>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete French translations?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes pending translations for this locale. Published files are not affected.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive">Delete translations</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  ),
  play: async () => {
    const dialog = await open("Delete locale");
    await expect(dialog).toHaveAccessibleName("Delete French translations?");
    // A press outside doesn't answer the question, and the safe answer has focus.
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());
  },
};

/** `size="sm"` with an icon, for a short question. */
export const WithMedia: Story = {
  render: () => (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" />}>Archive project</AlertDialogTrigger>
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogMedia>
            <ArchiveIcon aria-hidden />
          </AlertDialogMedia>
          <AlertDialogTitle>Archive mobile checkout?</AlertDialogTitle>
          <AlertDialogDescription>
            Archived projects can be restored by an admin.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction>Archive</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  ),
  play: async () => {
    await open("Archive project");
  },
};

/** `size="xl"` for a question that shows what will change, such as a list or a comparison. */
export const Wide: Story = {
  render: () => (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" />}>Change rules</AlertDialogTrigger>
      <AlertDialogContent size="xl">
        <AlertDialogHeader>
          <AlertDialogTitle>Change the audience rules?</AlertDialogTitle>
          <AlertDialogDescription>
            People who no longer match leave the audience straight away.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction>Change audience rules</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  ),
  play: async () => {
    await expect(await open("Change rules")).toHaveClass("sm:max-w-xl");
  },
};
