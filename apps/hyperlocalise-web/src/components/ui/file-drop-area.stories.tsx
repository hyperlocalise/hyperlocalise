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
  args: { onFiles: fn() },
  decorators: [
    (Story) => (
      <div className="flex max-w-md flex-col gap-4 p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FileDropArea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: (args) => (
    <>
      <FileDropArea {...args} hint="CSV, up to 2 MB" accept=".csv" maxSize={2 * MEGABYTE} />
      <FileDropArea {...args} size="compact" multiple hint="Up to 20 files" maxFiles={20} />
      <FileDropArea {...args} size="compact" disabled />
      <FileDropArea {...args} busy title="Reading brand-terms.csv" />
      <FileDropArea {...args} size="compact" error="The file has no rows." />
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
