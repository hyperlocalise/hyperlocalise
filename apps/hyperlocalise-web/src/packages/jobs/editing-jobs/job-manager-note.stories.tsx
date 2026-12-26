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
import { useState, type ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor } from "storybook/test";

import { JobManagerNote, type ManagerNote } from "./job-manager-note";

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const note: ManagerNote = {
  text: `The client renews in March and will read the German closely, so please check Ana's work before it goes out.

The real deadline is Friday noon. Ana was told Thursday, because the last two deliveries were late.

Budget is A$1,200 and the quote was A$1,140. Ask me before you approve extra hours.`,
  version: 1,
  updatedAt: hoursAgo(5),
  updatedBy: { userId: "mia", name: "Mia Tran" },
};
const none: ManagerNote = { text: "", version: 0, updatedAt: null, updatedBy: null };

const saved: ComponentProps<typeof JobManagerNote>["onSave"] = async () => "saved";

const meta = {
  title: "Packages/Jobs/Editing jobs/Job Manager Note",
  component: JobManagerNote,
  args: { note, maxLength: 20_000, onSave: saved },
  render: function Render(args) {
    const [current, setCurrent] = useState(args.note);
    return (
      <JobManagerNote
        {...args}
        note={current}
        onSave={async (text, baseVersion) => {
          const result = await args.onSave(text, baseVersion);
          setCurrent(
            result === "changed"
              ? {
                  text: "Budget is now A$1,500.",
                  version: baseVersion + 1,
                  updatedAt: hoursAgo(0),
                  updatedBy: { userId: "jonas", name: "Jonas Weber" },
                }
              : {
                  text,
                  version: baseVersion + 1,
                  updatedAt: hoursAgo(0),
                  updatedBy: { userId: "me", name: "Alex Morgan" },
                },
          );
          return result;
        }}
      />
    );
  },
} satisfies Meta<typeof JobManagerNote>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithNote: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Edit note" }));
    const field = canvas.getByRole("textbox", { name: "Note for managers" });
    await userEvent.type(field, " Thanks!");
    await userEvent.click(canvas.getByRole("button", { name: "Save note" }));
    await waitFor(() => expect(canvas.getByText(/extra hours\. Thanks!/)).toBeVisible());
  },
};

export const NoNote: Story = { args: { note: none } };

export const Editing: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Edit note" }));
    await expect(canvas.getByRole("textbox", { name: "Note for managers" })).toHaveFocus();
  },
};

/** Another manager saved while this person was writing. Both texts stay on the page. */
export const ChangedMeanwhile: Story = {
  args: { onSave: async (_text, baseVersion) => (baseVersion === 1 ? "changed" : "saved") },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Edit note" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Note for managers" }), " Thanks!");
    await userEvent.click(canvas.getByRole("button", { name: "Save note" }));
    await waitFor(() =>
      expect(
        canvas.getByText("Jonas Weber changed this note while you were writing"),
      ).toBeVisible(),
    );
    await expect(canvas.getByRole("button", { name: "Replace with mine" })).toBeEnabled();
  },
};

export const SaveFailed: Story = {
  args: {
    note: none,
    onSave: async () => {
      throw new Error("The server is busy. Try again in a moment.");
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add a note for managers" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Note for managers" }), "Friday");
    await userEvent.click(canvas.getByRole("button", { name: "Save note" }));
    await expect(await canvas.findByText("Couldn't save the note")).toBeVisible();
  },
};

const longNote = `Kostenstelle Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft, brief at https://drive.example.com/file/d/1aB2cD3eF4gH5iJ6kL7mN8oP9qR0sT1uV2wX3yZ4aB5cD6eF7gH8iJ9k/view?usp=sharing&resourcekey=0-aBcDeFgHiJkLmNoPqRsTuV

<b>Không gửi</b> cho khách trước thứ Sáu 🙅🏽‍♀️. ส่งงานก่อนเที่ยงวันศุกร์

${Array.from(
  { length: 30 },
  (_, index) => `${index + 1}. Ask before you approve extra hours for this step.`,
).join("\n")}`;

/** A pasted link, a long word, many lines, and a writer known only by their email address. */
export const LongNote: Story = {
  args: {
    note: {
      ...note,
      text: longNote,
      updatedBy: {
        userId: "bart",
        name: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Show more" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Edit note" })).toBeVisible();
  },
};

/** The writer has left the workspace, and the note is one word in Arabic. */
export const ShortestNote: Story = {
  args: { note: { ...note, text: "الجمعة", updatedAt: hoursAgo(24 * 400), updatedBy: null } },
};

export const TooLong: Story = {
  args: { note: { ...note, text: longNote }, maxLength: 1_000 },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Edit note" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Note for managers" }), "!");
    await expect(canvas.getByRole("alert")).toHaveTextContent("1,000 characters");
    await expect(canvas.getByRole("button", { name: "Save note" })).toBeDisabled();
  },
};

/** What another manager wrote is as long, and so is their name. */
export const LongChangedMeanwhile: Story = {
  args: { note: LongNote.args!.note },
  render: function Render(args) {
    const [version, setVersion] = useState(1);
    return (
      <JobManagerNote
        {...args}
        note={{ ...args.note, version, text: version === 1 ? "Friday" : args.note.text }}
        onSave={async () => {
          setVersion(2);
          return "changed";
        }}
      />
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Edit note" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "Note for managers" }), " noon");
    await userEvent.click(canvas.getByRole("button", { name: "Save note" }));
    await expect(await canvas.findByRole("button", { name: "Replace with mine" })).toBeEnabled();
  },
};
