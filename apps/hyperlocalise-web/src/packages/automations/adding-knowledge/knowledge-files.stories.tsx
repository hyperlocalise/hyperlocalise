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
import { useState } from "react";
import { expect, waitFor, userEvent } from "storybook/test";

import { KnowledgeFiles, KnowledgeFilesSaveFirst, type KnowledgeFile } from "./knowledge-files";

const FILES: KnowledgeFile[] = [
  { id: "style", filename: "brand-voice-de.md", byteSize: 18_400, extractedCharacterCount: 4_120 },
  { id: "scan", filename: "scanned-terms.pdf", byteSize: 912_000, extractedCharacterCount: 0 },
];

const meta = {
  title: "Packages/Automations/Adding knowledge",
  decorators: [
    (Story) => (
      <main className="max-w-xl p-6">
        <Story />
      </main>
    ),
  ],
} satisfies Meta;

// The file input itself is hidden, so it takes no pointer.
const uploader = userEvent.setup({ pointerEventsCheck: 0 });

export default meta;
type Story = StoryObj<typeof meta>;

function FilesStory({
  maxFiles = 20,
  failing = false,
  held = false,
}: {
  maxFiles?: number;
  failing?: boolean;
  /** The upload stops partway, so that its progress can be looked at. */
  held?: boolean;
}) {
  const [files, setFiles] = useState(FILES);
  return (
    <KnowledgeFiles
      files={files}
      status="ready"
      maxFiles={maxFiles}
      accept=".md,.pdf"
      problemOf={() => "too_large"}
      onUpload={async (file, onSent) => {
        onSent(68, 100);
        if (held) await new Promise(() => {});
        if (failing) throw new Error("too large");
        const added = {
          id: "new",
          filename: file.name,
          byteSize: 900,
          extractedCharacterCount: 850,
        };
        setFiles((current) => [...current, added]);
        return added;
      }}
      onRemove={async ({ id }) => {
        if (failing) throw new Error("no");
        setFiles((current) => current.filter((file) => file.id !== id));
      }}
    />
  );
}

export const AddAndRemove: Story = {
  render: () => <FilesStory />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    await uploader.upload(input, new File(["Guide"], "translation-guide.md"));
    await waitFor(() => expect(canvas.getByText("Added")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Remove scanned-terms.pdf" }));
    await waitFor(() => expect(canvas.getByText("Removed")).toBeVisible());
  },
};

/** Each failure is shown where it happened, and the one for a removal stays with its file. */
export const Failures: Story = {
  render: () => <FilesStory failing />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Remove brand-voice-de.md" }));
    const row = canvas.getByText("brand-voice-de.md").closest("li");
    await waitFor(() => expect(row).toHaveTextContent("Couldn't remove that file"));

    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    await uploader.upload(input, new File(["Guide"], "translation-guide.md"));
    await waitFor(() =>
      expect(canvas.getByText("Knowledge files must be 25 MB or smaller.")).toBeVisible(),
    );
  },
};

/** The new file says how far it is, where it will be in the list. */
export const Uploading: Story = {
  render: () => <FilesStory held />,
  play: async ({ canvas, canvasElement }) => {
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    await uploader.upload(input, new File(["x".repeat(60_000)], "translation-guide.md"));
    await waitFor(() => expect(canvas.getByText(/68%/)).toBeVisible());
    await expect(canvas.getByRole("button", { name: "Upload file" })).toBeDisabled();
  },
};

export const Full: Story = {
  render: () => <FilesStory maxFiles={2} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Upload file" })).toBeDisabled();
  },
};

export const SaveFirst: Story = { render: () => <KnowledgeFilesSaveFirst /> };
