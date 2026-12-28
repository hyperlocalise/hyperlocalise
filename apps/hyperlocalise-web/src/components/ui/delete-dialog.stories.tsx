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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { ProjectsIcon } from "./app-icons";
import { Button } from "./button";
import { DeleteDialog, DeleteDialogAffected } from "./delete-dialog";
import { FailureNotice } from "./failure-notice";

const meta = {
  title: "UI/Delete Dialog",
  component: DeleteDialog,
  subcomponents: { DeleteDialogAffected },
  tags: ["autodocs"],
  args: {
    trigger: <Button variant="outline">Delete</Button>,
    title: "Delete checkout.json?",
    description: "Its 240 strings and their translations in 12 languages are deleted too.",
    confirmLabel: "Delete file",
    onConfirm: fn(),
    onOpenChange: fn(),
    pending: false,
    confirmDisabled: false,
  },
  argTypes: {
    title: { control: "text" },
    description: { control: "text" },
    warning: { control: "text" },
    typeName: { control: "text" },
    confirmLabel: { control: "text" },
    icon: { control: false },
    open: { control: false },
    trigger: { control: false },
    failure: { control: false },
    otherAction: { control: false },
    children: { control: false },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button"));
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(dialog).toBeVisible());
  },
} satisfies Meta<typeof DeleteDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * For anything that is gone for good. The title names it, the description says what goes with it,
 * and the button repeats the verb and the kind of thing. If it can come back, don't ask: offer Undo
 * where it was.
 */
export const Default: Story = {};

/** `typeName` is only for a whole project, translation memory or glossary. */
export const TypeTheName: Story = {
  args: {
    title: "Delete Product terminology?",
    description: "Its 240 terms are deleted too, with their history.",
    confirmLabel: "Delete glossary",
    typeName: "Product terminology",
    children: (
      <DeleteDialogAffected
        title="2 projects will stop getting terms and checks from it"
        icon={ProjectsIcon}
        items={[
          { id: "1", name: "Product website" },
          { id: "2", name: "Help center" },
        ]}
        note="Translations in those projects stay as they are."
      />
    ),
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button"));
    const confirm = await screen.findByRole("button", { name: "Delete glossary" });
    const field = screen.getByRole("textbox", { name: "Type Product terminology to confirm" });
    // Focus starts on the safe answer.
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());
    await userEvent.type(field, "product terminology{Enter}");
    await expect(confirm).toBeDisabled();
    await expect(args.onConfirm).not.toHaveBeenCalled();
    await userEvent.clear(field);
    await userEvent.type(field, "Product terminology");
    await waitFor(() => expect(confirm).toBeEnabled());
  },
};

/** `warning` says something more exact than "You can't undo this." */
export const OwnWarning: Story = {
  args: {
    trigger: <Button variant="outline">Disconnect</Button>,
    title: "Disconnect Zendesk?",
    description: "Automations stop translating its articles. Translations in Zendesk stay.",
    warning: "To connect again, you need the API token.",
    confirmLabel: "Disconnect",
  },
};

/** `otherAction` is a way to keep it, at the start of the buttons. */
export const AnotherWay: Story = {
  args: {
    title: "Delete Brand names?",
    description: "Its 18 accepted words are deleted too.",
    confirmLabel: "Delete dictionary",
    otherAction: <Button variant="ghost">Archive instead</Button>,
  },
};

/** The dialog stays open with what went wrong, so people can try again. */
export const Failed: Story = {
  args: {
    failure: (
      <FailureNotice
        title="Couldn't delete the file"
        reason="A job is still translating it. Cancel the job first."
      />
    ),
  },
};

/** Long names wrap, and a long list scrolls. */
export const LongContent: Story = {
  tags: ["!autodocs"],
  args: {
    title:
      "Delete Customer-facing marketing website, mobile apps and transactional emails for Europe, the Middle East and Africa (2026 relaunch)?",
    description: "Its 1,284,930 terms are deleted too, with their history.",
    confirmLabel: "Delete glossary",
    typeName:
      "Customer-facing marketing website, mobile apps and transactional emails for Europe, the Middle East and Africa (2026 relaunch)",
    children: (
      <DeleteDialogAffected
        title="48 projects will stop getting terms and checks from it"
        icon={ProjectsIcon}
        items={Array.from({ length: 48 }, (_, index) => ({
          id: String(index),
          name:
            index === 1
              ? "com.example.international.storefront.checkout.payments.configuration.v2"
              : `Website ${index + 1}`,
        }))}
        note="Translations in those projects stay as they are."
      />
    ),
  },
};

export const OnAPhone: Story = {
  ...LongContent,
  globals: { viewport: { value: "mobile1", isRotated: false } },
};
