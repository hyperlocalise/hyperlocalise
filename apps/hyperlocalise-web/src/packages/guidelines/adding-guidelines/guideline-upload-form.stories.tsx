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
import { useState, type ComponentProps } from "react";
import { expect, fn, waitFor } from "storybook/test";

import { GuidelineUploadForm } from "./guideline-upload-form";
import { GuidelineUploadStore } from "./guideline-upload-store";

function Example({
  file,
  ...props
}: Omit<ComponentProps<typeof GuidelineUploadForm>, "store"> & { file: File | null }) {
  const [store] = useState(() => {
    const created = new GuidelineUploadStore();
    created.stageFile(file);
    return created;
  });
  return <GuidelineUploadForm {...props} store={store} />;
}

const meta = {
  title: "Packages/Guidelines/Adding guidelines/Form",
  component: Example,
  parameters: { layout: "padded" },
  args: {
    file: new File(["# Tone"], "tone.md"),
    localeSuggestions: [],
    projects: [{ id: "app", name: "Mobile app" }],
    loadingProjects: false,
    backLink: <a href="#guidelines">Guidelines</a>,
    isSaved: false,
    onUpload: async () => undefined,
  },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { onUpload: fn(async () => undefined) },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Upload guideline" }));
    await waitFor(() => expect(args.onUpload).toHaveBeenCalledWith(args.file));
  },
};

export const NothingChosen: Story = { args: { file: null } };

export const UploadFailed: Story = {
  args: {
    onUpload: async () => {
      throw new Error("The file is too large.");
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Upload guideline" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("The file is too large.");
  },
};

export const AssigningProjects: Story = {
  args: { isSaved: true, assigning: { completed: 3, total: 8, onStop: fn() } },
};
