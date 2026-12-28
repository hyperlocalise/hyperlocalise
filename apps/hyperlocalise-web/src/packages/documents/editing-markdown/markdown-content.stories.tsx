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

import { Box } from "@/components/ui/layout/box";

import { MarkdownContent, MarkdownPreview } from "./markdown-content";
import { MentionReaderProvider } from "./mention-reader";

const note = [
  "## Campaign banner",
  "",
  "Draft for the German launch page. Ask [@Mai](mention:user:user-1) before you change it.",
  "",
  "![Launch banner](/images/claude.png)",
  "",
  "- Keep the product name in English",
  "- [x] Checked by legal",
].join("\n");

const meta = {
  title: "Packages/Documents/Editing markdown/Markdown Content",
  component: MarkdownContent,
  subcomponents: { MarkdownPreview },
  tags: ["autodocs"],
  argTypes: { value: { control: "text" } },
  decorators: [
    (Story) => (
      <Box maxWidth="form" padding="3u">
        <Story />
      </Box>
    ),
  ],
  args: { value: note, onOpenMention: fn() },
} satisfies Meta<typeof MarkdownContent>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Formatted text with nothing around it. Clicking a mention tells the app to open it. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    await expect(await canvas.findByRole("img", { name: "Launch banner" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("link", { name: "@Mai" }));
    await expect(args.onOpenMention).toHaveBeenCalledOnce();
  },
};

/** Inside `MentionReaderProvider`, a mention of the person who reads is solid blue. */
export const MentionsReader: Story = {
  render: (args) => (
    <MentionReaderProvider userId="user-1">
      <MarkdownContent {...args} />
    </MentionReaderProvider>
  ),
  play: async ({ canvas }) => {
    const mention = await canvas.findByRole("link", { name: "@Mai" });
    await expect(mention.querySelector("[data-mention-reader]")).toHaveTextContent("@Mai");
  },
};

/** With `openImages`, a click on an image or Enter opens it at full size. */
export const OpenImages: Story = {
  args: { openImages: true },
  play: async ({ canvas }) => {
    const image = await canvas.findByRole("button", { name: "Open image: Launch banner" });
    image.focus();
    await userEvent.keyboard("{Enter}");
    const viewer = await screen.findByRole("dialog", { name: "Launch banner" });
    await waitFor(() => expect(viewer).toBeVisible());
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(viewer).not.toBeInTheDocument());
    await expect(image).toHaveFocus();
  },
};

/** `MarkdownPreview` is a box around it, for a saved description. */
export const Preview: Story = {
  render: ({ value, onOpenMention }) => (
    <MarkdownPreview value={value} onOpenMention={onOpenMention} />
  ),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Campaign banner" }),
    ).toBeInTheDocument();
  },
};

/** `MarkdownPreview` also says when there is nothing. */
export const EmptyPreview: Story = {
  args: { value: "" },
  render: ({ value }) => <MarkdownPreview value={value} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No description")).toBeInTheDocument();
  },
};

/** A long word and an address wrap instead of widening the page. */
export const LongText: Story = {
  tags: ["!autodocs"],
  args: {
    value: [
      "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft".repeat(3),
      `https://example.com/${"campaign-".repeat(30)}`,
    ].join("\n\n"),
  },
  play: async ({ canvas }) => {
    const text = await canvas.findByLabelText("Markdown content");
    await expect(text.scrollWidth).toBeLessThanOrEqual(text.clientWidth);
  },
};
