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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Box } from "@/components/ui/layout/box";

import { MarkdownEditor } from "./markdown-editor";
import type { MarkdownImages } from "./markdown-editor.types";
import type { MarkdownMentions } from "./mention-links";

const sampleMarkdown = [
  "## Launch notes",
  "",
  "Keep product names in English.",
  "",
  "- Confirm tone with legal",
  "- [ ] Ready for review",
].join("\n");

const markdownWithImage = [
  "## Campaign banner",
  "",
  "Draft hero for the German launch page:",
  "",
  "![Launch banner](/images/claude.png)",
  "",
  "Keep the product name in English.",
].join("\n");

const markdownWithTable = [
  "Use these terms on checkout buttons.",
  "",
  "| Term | Use it for |",
  "| --- | --- |",
  "| **Pay** | The last step |",
  "| Continue | Every step before it |",
].join("\n");

const markdownWithProxyImage = [
  "## Uploaded asset",
  "",
  "![Story upload](/images/claude.png)",
  "",
  "Paste or drop another image, or use `/image`.",
].join("\n");

const sampleImages: MarkdownImages = {
  upload: async () => ({ url: "/images/claude.png" }),
};

const longMentions: MarkdownMentions = {
  search: () => ({
    users: Array.from({ length: 8 }, (_, index) => ({
      kind: "user" as const,
      id: `user-${index + 1}`,
      userId: `user-${index + 1}`,
      displayName: `Teammate ${index + 1}`,
      email: `teammate${index + 1}@example.com`,
      avatarUrl: null,
    })),
    issues: Array.from({ length: 8 }, (_, index) => ({
      kind: "issue" as const,
      id: `issue-${index + 1}`,
      issueId: `issue-${index + 1}`,
      projectId: "project-1",
      displayKey: `HL-${index + 1}`,
      title: `Review the launch copy, part ${index + 1}`,
    })),
  }),
};

/** Checks that the highlighted option can be seen in full, clear of the blurred edges. */
async function expectHighlightInView(menu: HTMLElement, optionIndex: number) {
  await waitFor(async () => {
    const options = menu.querySelectorAll<HTMLElement>('[role="option"]');
    const option = options[optionIndex < 0 ? options.length + optionIndex : optionIndex]!;
    const viewport = option.closest<HTMLElement>("[data-slot=scroll-area-viewport]")!;
    const box = option.getBoundingClientRect();
    const area = viewport.getBoundingClientRect();
    await expect(option).toHaveAttribute("aria-selected", "true");
    await expect(box.top).toBeGreaterThanOrEqual(area.top);
    await expect(box.bottom).toBeLessThanOrEqual(area.bottom);
  });
}

/** Walks a menu with the arrow keys, down to its end, around to the start and back. */
async function walkMenuWithArrowKeys(menuSelector: string) {
  const menu = await waitFor(() => {
    const element = document.querySelector<HTMLElement>(menuSelector);
    if (!element?.querySelector('[role="option"]')) throw new Error("The menu is not open yet");
    return element;
  });
  const viewport = menu.querySelector<HTMLElement>("[data-slot=scroll-area-viewport]")!;
  const count = menu.querySelectorAll('[role="option"]').length;
  await expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight);

  for (let index = 1; index < count; index += 1) {
    await userEvent.keyboard("{ArrowDown}");
    await expectHighlightInView(menu, index);
  }
  await userEvent.keyboard("{ArrowDown}");
  await expectHighlightInView(menu, 0);
  // The first section's heading comes back too.
  await waitFor(() => expect(viewport.scrollTop).toBe(0));
  await userEvent.keyboard("{ArrowUp}");
  await expectHighlightInView(menu, -1);
  return { menu, viewport };
}

function MarkdownEditorHost({
  initialValue,
  onChange = fn(),
  ...props
}: Partial<ComponentProps<typeof MarkdownEditor>> & { initialValue: string }) {
  const [value, setValue] = useState(initialValue);

  return (
    <MarkdownEditor
      ariaLabel="Markdown editor"
      placeholder="Write, or type / for blocks…"
      {...props}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

const meta = {
  title: "Packages/Documents/Editing markdown/Markdown Editor",
  component: MarkdownEditor,
  tags: ["autodocs"],
  argTypes: {
    value: { control: false },
    images: { control: false },
    mentions: { control: false },
    selectionAi: { control: false },
  },
  render: ({ value, ...args }) => (
    <Box maxWidth="form" padding="3u">
      <MarkdownEditorHost {...args} initialValue={value} />
    </Box>
  ),
  args: {
    value: sampleMarkdown,
    onChange: fn(),
  },
} satisfies Meta<typeof MarkdownEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

/** People write formatted text. Typing / lists the blocks to add. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Markdown editor" })).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Launch notes" })).toBeInTheDocument();
  },
};

/** Images show in the text. */
export const WithImage: Story = {
  args: {
    value: markdownWithImage,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Markdown editor" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Launch banner" })).toBeInTheDocument();
  },
};

/** Tables too. */
export const WithTable: Story = {
  args: {
    value: markdownWithTable,
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeInTheDocument();
    await expect(canvas.getByRole("cell", { name: "The last step" })).toBeInTheDocument();
  },
};

/** `images` adds a button, and lets people paste or drop an image. */
export const WithImageUpload: Story = {
  args: {
    value: markdownWithProxyImage,
    images: sampleImages,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Markdown editor" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Insert image" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Story upload" })).toBeInTheDocument();
  },
};

/** `variant="minimal"` has no toolbar. */
export const Minimal: Story = {
  args: {
    value: markdownWithImage,
    variant: "minimal",
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Markdown editor" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Insert image" })).not.toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Launch banner" })).toBeInTheDocument();
  },
};

/** `variant="compact"` is one line high, for replies. */
export const Compact: Story = {
  args: { value: "", variant: "compact", mentions: longMentions },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Markdown editor" })).toBeInTheDocument();
  },
};

/** `disabled` shows the text and takes no changes. */
export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    const editor = await canvas.findByLabelText("Markdown editor");
    await expect(editor).toHaveAttribute("contenteditable", "false");
    await expect(canvas.queryByRole("button", { name: "Bold" })).not.toBeInTheDocument();
  },
};

/** A long word and an address wrap instead of widening the editor. */
export const LongText: Story = {
  tags: ["!autodocs"],
  args: {
    value: [
      "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft".repeat(3),
      `https://example.com/${"campaign-".repeat(30)}`,
    ].join("\n\n"),
  },
  play: async ({ canvas }) => {
    const editor = canvas.getByRole("textbox", { name: "Markdown editor" });
    await expect(editor.scrollWidth).toBeLessThanOrEqual(editor.clientWidth);
  },
};

export const SlashImageCommand: Story = {
  tags: ["!autodocs"],
  args: {
    value: "",
  },
  play: async ({ canvas }) => {
    const editor = canvas.getByRole("textbox", { name: "Markdown editor" });
    await userEvent.click(editor);
    await userEvent.keyboard("/");
    await expect(await screen.findByText("Image")).toBeInTheDocument();
  },
};

/** The slash list renders inside the dialog, which covers the rest of the page. */
export const SlashListInDialog: Story = {
  tags: ["!autodocs"],
  render: () => (
    <Dialog defaultOpen>
      <DialogContent>
        <DialogTitle>New issue</DialogTitle>
        <DialogDescription>Describe the issue.</DialogDescription>
        <MarkdownEditorHost initialValue="" />
      </DialogContent>
    </Dialog>
  ),
  play: async () => {
    const dialog = await screen.findByRole("dialog", { name: "New issue" });
    const editor = await waitFor(() => {
      const element = dialog.querySelector<HTMLElement>('[contenteditable="true"]');
      if (!element) throw new Error("The editor is not ready yet");
      return element;
    });
    // The dialog takes focus first.
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    await userEvent.click(editor);
    await userEvent.type(editor, "/");
    const option = await waitFor(() => {
      const element = document.querySelector<HTMLElement>("[data-markdown-slash-menu] button");
      if (!element) throw new Error("The slash list is not open yet");
      return element;
    });
    await waitFor(() => {
      const box = option.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return expect(option.contains(top)).toBe(true);
    });
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(document.querySelector("[data-markdown-slash-menu]")).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(dialog).toBeVisible());
  },
};

/** The slash list is taller than its popup, so it follows the highlighted option. */
export const SlashListKeyboard: Story = {
  tags: ["!autodocs"],
  args: { value: "" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("textbox", { name: "Markdown editor" }));
    await userEvent.keyboard("/");
    const { menu, viewport } = await walkMenuWithArrowKeys("[data-markdown-slash-menu]");
    // Typing filters the list and highlights its first option again.
    await expect(viewport.scrollTop).toBeGreaterThan(0);
    await userEvent.keyboard("e");
    await expectHighlightInView(menu, 0);
    await waitFor(() => expect(viewport.scrollTop).toBe(0));
  },
};

/** The mention list is taller than its popup, so it follows the highlighted option. */
export const MentionListKeyboard: Story = {
  tags: ["!autodocs"],
  args: { value: "", mentions: longMentions },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("textbox", { name: "Markdown editor" }));
    await userEvent.keyboard("@");
    await walkMenuWithArrowKeys("[data-markdown-mention-menu]");
  },
};

/** Everyone on the project and its teams are one mention each, and say how many people they tell. */
export const MentionGroups: Story = {
  tags: ["!autodocs"],
  args: {
    value: "",
    mentions: {
      search: () => ({
        users: [
          {
            kind: "user",
            id: "user:grace",
            userId: "grace",
            displayName: "Grace Hopper",
            email: "grace@example.com",
            avatarUrl: null,
          },
        ],
        groups: [
          {
            kind: "group",
            id: "everyone",
            href: "mention:everyone",
            displayName: "Everyone",
            description: "12 people on this project",
          },
          {
            kind: "group",
            id: "team:reviewers",
            href: "mention:team:reviewers",
            displayName: "French reviewers",
            description: "4 people on this project",
          },
        ],
        issues: [],
      }),
    },
  },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("textbox", { name: "Markdown editor" }));
    await userEvent.keyboard("@");
    const body = within(document.body);
    await expect(await body.findByRole("option", { name: /Everyone 12 people/ })).toBeVisible();
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await expect(args.onChange).toHaveBeenLastCalledWith(
      expect.stringContaining("[@Everyone](mention:everyone)"),
    );
  },
};

/** An image that did not upload says so under the text. */
export const ImageNotUploaded: Story = {
  args: { images: { upload: () => Promise.reject(new Error("offline")) } },
  play: async ({ canvas }) => {
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File(["image"], "launch-banner.png", { type: "image/png" }));
    (await canvas.findByRole("textbox", { name: "Markdown editor" })).dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
    );
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Couldn't upload launch-banner.png",
    );
  },
};
