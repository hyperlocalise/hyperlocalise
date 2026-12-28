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
import * as React from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { FileDropArea, FilePickerButton, FileRow } from "./file-drop-area";

const MEGABYTE = 1024 * 1024;

const meta = {
  title: "UI/File Drop Area",
  component: FileDropArea,
  subcomponents: { FileRow, FilePickerButton },
  tags: ["autodocs"],
  args: { onFiles: fn(), size: "default", multiple: false, disabled: false, busy: false },
  argTypes: {
    title: { control: "text" },
    hint: { control: "text" },
    error: { control: "text" },
    accept: { control: "text" },
  },
  decorators: [
    (Story) => (
      <div className="flex max-w-md flex-col gap-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FileDropArea>;

export default meta;
type Story = StoryObj<typeof meta>;

/** `hint` says which types and sizes it takes, and `accept` and `maxSize` check them. */
export const Default: Story = {
  args: { hint: "CSV, up to 2 MB", accept: ".csv", maxSize: 2 * 1024 * 1024 },
};

function holdOver(canvasElement: HTMLElement, types: string[]) {
  const dataTransfer = new DataTransfer();
  for (const [index, type] of types.entries()) {
    dataTransfer.items.add(new File(["x"], `file-${index}`, { type }));
  }
  const zone = canvasElement.querySelector("[aria-live]")!;
  zone.dispatchEvent(new DragEvent("dragenter", { bubbles: true, cancelable: true, dataTransfer }));
}

/** The icon opens into as many cards as there are files, up to three, with their number on top. */
export const HeldOver: Story = {
  args: { multiple: true, hint: "CSV, up to 2 MB", accept: ".csv,text/csv" },
  play: async ({ canvas, canvasElement }) => {
    holdOver(canvasElement, ["text/csv", "text/csv", "text/csv", "text/csv"]);
    await waitFor(() => expect(canvas.getByText("Drop 4 files to add")).toBeVisible());
    await expect(canvas.getByText("Drop files here")).not.toBeVisible();
  },
};

/** Files of a type that is not taken say so before they are dropped. */
export const HeldNotAccepted: Story = {
  args: { size: "compact", hint: "CSV, up to 2 MB", accept: ".csv,text/csv" },
  play: async ({ canvas, canvasElement }) => {
    holdOver(canvasElement, ["image/png"]);
    await waitFor(() => expect(canvas.getByText("This file can’t be added here")).toBeVisible());
  },
};

/** `size="compact"` is one row, for use above a list of files. */
export const Compact: Story = {
  args: { size: "compact", multiple: true, hint: "Up to 20 files", maxFiles: 20 },
};

/** `busy` while it reads or uploads. Say what is happening in the title. */
export const Busy: Story = { args: { busy: true, title: "Reading brand-terms.csv" } };

/** `error` is for a failed upload. It explains refused files by itself. */
export const WithError: Story = { args: { size: "compact", error: "The file has no rows." } };

export const Disabled: Story = { args: { size: "compact", disabled: true } };

/** `FileRow` shows a chosen file. Its children go before the remove button. */
export const Rows: Story = {
  render: () => (
    <>
      <FileRow file={{ name: "brand-terms.csv", size: 48_200 }} onRemove={fn()} />
      <FileRow
        file={{
          name: "a-very-long-file-name-that-does-not-fit-on-one-line-in-a-narrow-dialog.xlsx",
          size: 3.4 * MEGABYTE,
        }}
        onRemove={fn()}
      >
        <FilePickerButton variant="ghost" onFiles={fn()}>
          Replace
        </FilePickerButton>
      </FileRow>
    </>
  ),
};

function ChosenFiles() {
  const [files, setFiles] = React.useState<File[]>([]);
  return (
    <>
      <FileDropArea
        accept=".csv"
        multiple
        hint="CSV files"
        onFiles={(added) => setFiles((current) => [...current, ...added])}
      />
      {files.map((file) => (
        <FileRow
          key={file.name}
          file={file}
          onRemove={() => setFiles((current) => current.filter((item) => item !== file))}
        />
      ))}
    </>
  );
}

/** The component does not keep files, so hold them yourself and list them below. */
export const ChooseAndRemove: Story = {
  render: () => <ChosenFiles />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    const user = userEvent.setup({ pointerEventsCheck: 0, applyAccept: false });
    await user.upload(input, new File(["{}"], "terms.json"));
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("terms.json"));
    await user.upload(input, new File(["en,fr"], "terms.csv"));
    await user.click(await canvas.findByRole("button", { name: "Remove terms.csv" }));
    await waitFor(() => expect(canvas.queryByText("terms.csv")).toBeNull());
  },
};
