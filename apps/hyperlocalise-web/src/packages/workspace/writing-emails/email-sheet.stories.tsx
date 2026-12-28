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
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { EmailSheet } from "./email-sheet";
import type { SaveEmailResult } from "./emails";
import {
  emailRulesFixture,
  loadPreviewFixture,
  savedEmailsFixture,
} from "./writing-emails.fixture";

const written = savedEmailsFixture.filter(({ type }) => type === "job_assigned");

const meta = {
  title: "Packages/Workspace/Writing emails/Email",
  component: EmailSheet,
  args: {
    type: "job_assigned",
    saved: written,
    rules: emailRulesFixture,
    testAddress: "maya@example.com",
    loadPreview: loadPreviewFixture,
    onSave: fn(async (draft, revision: number): Promise<SaveEmailResult> => ({
      status: "saved",
      saved: { ...draft, revision: revision + 1 },
    })),
    onSendTest: fn(async () => {}),
    onClose: fn(),
  },
} satisfies Meta<typeof EmailSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

const openSheet = async () => within(await screen.findByRole("dialog", { name: "Job assigned" }));

export const Default: Story = {
  play: async () => {
    const sheet = await openSheet();
    await expect(await sheet.findByText("Maya, Checkout page is yours")).toBeInTheDocument();
    await expect(sheet.getByRole("button", { name: "Save" })).toBeDisabled();
  },
};

/** Until people write something, the fields show what is sent now. */
export const NothingWritten: Story = {
  args: { saved: [] },
  play: async () => {
    const sheet = await openSheet();
    await sheet.findByTitle("Preview of the email");
    await expect(sheet.queryByRole("button", { name: "Use our words" })).not.toBeInTheDocument();
  },
};

export const Grouped: Story = {
  play: async ({ userEvent }) => {
    const sheet = await openSheet();
    await userEvent.click(await sheet.findByRole("radio", { name: "Grouped" }));
    await expect(await sheet.findByText("2 updates in Northwind")).toBeInTheDocument();
  },
};

/** Insert puts in what differs for each email, and the preview fills it in. */
export const InsertsAndSaves: Story = {
  args: { saved: [] },
  play: async ({ args, userEvent }) => {
    const sheet = await openSheet();
    const subject = await sheet.findByRole("textbox", { name: "Subject" });
    await userEvent.click(sheet.getByRole("button", { name: "Insert into Subject" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "What it is about" }));
    await waitFor(() => expect(subject).toHaveFocus());
    await userEvent.keyboard("!");
    await expect(await sheet.findByText("Checkout page!")).toBeInTheDocument();

    await userEvent.click(sheet.getByRole("button", { name: "Save" }));
    await expect(args.onSave).toHaveBeenCalledWith(
      { type: "job_assigned", locale: "all", subject: "{{title}}!", message: "" },
      0,
    );
    await expect(await sheet.findByText("Saved")).toBeInTheDocument();
  },
};

/** Typing two braces lists the same things as Insert. */
export const TypesAVariable: Story = {
  args: { saved: [] },
  play: async ({ userEvent }) => {
    const sheet = await openSheet();
    await userEvent.click(await sheet.findByRole("textbox", { name: "Message" }));
    await userEvent.keyboard("Due {{{{due");
    // Nothing outside of the sheet can be clicked, so the list has to be inside.
    await userEvent.click(await sheet.findByRole("option", { name: "Due date" }));
    await expect(sheet.getByRole("textbox", { name: "Message" })).toHaveTextContent("Due Due date");
  },
};

/** The word count comes with its unit, as the preview shows. */
export const WordCount: Story = {
  args: { saved: [] },
  play: async ({ userEvent }) => {
    const sheet = await openSheet();
    await userEvent.click(await sheet.findByRole("button", { name: "Insert into Subject" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Word count" }));
    await expect(await sheet.findByText("1,240 words")).toBeInTheDocument();
  },
};

/** A mistake says how to fix it, and stops saving and tests. */
export const WebAddress: Story = {
  args: {
    saved: [{ ...written[0]!, message: "Read https://example.com/rules and {{budget}} first." }],
  },
  play: async () => {
    const sheet = await openSheet();
    await expect(await sheet.findByRole("alert")).toHaveTextContent("https://example.com/rules");
    await expect(sheet.getByRole("button", { name: "Send me a test" })).toBeDisabled();
  },
};

/** Someone else saved the email meanwhile, so nothing is replaced without asking. */
export const ChangedBySomeoneElse: Story = {
  args: {
    onSave: fn(async (draft): Promise<SaveEmailResult> => ({
      status: "changed",
      latest: { ...draft, subject: "Theirs", message: "", revision: 7 },
    })),
  },
  play: async ({ args, userEvent }) => {
    const sheet = await openSheet();
    const subject = await sheet.findByRole("textbox", { name: "Subject" });
    await userEvent.click(subject);
    await userEvent.keyboard(" now");
    await userEvent.click(sheet.getByRole("button", { name: "Save" }));
    await expect(await sheet.findByRole("alert")).toHaveTextContent("Couldn't save the email");
    await userEvent.click(sheet.getByRole("button", { name: "Save" }));
    await expect(args.onSave).toHaveBeenLastCalledWith(expect.anything(), 7);
    await userEvent.click(await sheet.findByRole("button", { name: "Show their words" }));
    await waitFor(() => expect(subject).toHaveTextContent("Theirs"));
  },
};

/** Closing with something unsaved asks first. */
export const AsksBeforeDiscarding: Story = {
  play: async ({ args, userEvent }) => {
    const sheet = await openSheet();
    await userEvent.click(await sheet.findByRole("button", { name: "Use our words" }));
    await userEvent.click(sheet.getAllByRole("button", { name: "Close" }).at(-1)!);
    const question = within(await screen.findByRole("alertdialog"));
    await expect(args.onClose).not.toHaveBeenCalled();
    await userEvent.click(question.getByRole("button", { name: "Discard changes" }));
    await expect(args.onClose).toHaveBeenCalled();
  },
};

export const PreviewFailed: Story = {
  args: {
    loadPreview: fn(async () => {
      throw new Error("offline");
    }),
  },
};
