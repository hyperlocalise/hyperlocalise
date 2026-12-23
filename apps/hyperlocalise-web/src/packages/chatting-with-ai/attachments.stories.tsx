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
import { expect, fn, userEvent } from "storybook/test";

import {
  Attachment,
  AttachmentInfo,
  AttachmentPreview,
  AttachmentRemove,
  Attachments,
} from "./attachments";

const files = [
  {
    id: "1",
    type: "file" as const,
    filename: "checkout.png",
    mediaType: "image/png",
    url: "/images/unicorn.svg",
  },
  {
    id: "2",
    type: "file" as const,
    filename: "glossary-german-formal-2026-final-reviewed.csv",
    mediaType: "text/csv",
    url: "#",
  },
  {
    id: "3",
    type: "file" as const,
    filename: "walkthrough.mp3",
    mediaType: "audio/mpeg",
    url: "#",
  },
];

const meta = {
  title: "Packages/Chatting with AI/Attachments",
  component: Attachments,
} satisfies Meta<typeof Attachments>;

export default meta;
type Story = StoryObj<typeof meta>;

const onRemove = fn();

/** In the message box, before sending. */
export const Inline: Story = {
  args: { variant: "inline" },
  render: (args) => (
    <Attachments {...args}>
      {files.map((file) => (
        <Attachment key={file.id} data={file} onRemove={() => onRemove(file.id)}>
          <AttachmentPreview />
          <AttachmentInfo />
          <AttachmentRemove label={`Remove ${file.filename}`} />
        </Attachment>
      ))}
    </Attachments>
  ),
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Remove checkout.png" }));
    await expect(onRemove).toHaveBeenCalledWith("1");
  },
};

export const List: Story = {
  args: { variant: "list" },
  render: (args) => (
    <Attachments {...args}>
      {files.map((file) => (
        <Attachment key={file.id} data={file}>
          <AttachmentPreview />
          <AttachmentInfo showMediaType />
        </Attachment>
      ))}
    </Attachments>
  ),
};

export const Grid: Story = {
  args: { variant: "grid" },
  render: (args) => (
    <Attachments {...args}>
      {files.map((file) => (
        <Attachment key={file.id} data={file}>
          <AttachmentPreview />
        </Attachment>
      ))}
    </Attachments>
  ),
};
