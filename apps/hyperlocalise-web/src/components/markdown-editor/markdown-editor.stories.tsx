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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

import { MarkdownEditor, MarkdownPreview, type MarkdownMentionConfig } from "./markdown-editor";
import { markdownEditorImageMswHandlers } from "./markdown-editor-msw-handlers";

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
  "![Launch banner](https://placehold.co/640x360/png?text=Launch+banner)",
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
  "![Story upload](/api/orgs/acme/files/file_story_demo)",
  "",
  "Paste or drop another image, or use `/image`.",
].join("\n");

const longMentionConfig: MarkdownMentionConfig = {
  emptyLabel: "No matches",
  agentLabel: "Agent",
  usersSectionLabel: "Users",
  issuesSectionLabel: "Issues",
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
      status: "todo",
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
  chrome = "default",
  compact = false,
  imageUpload = null,
  mentionConfig = null,
  onChange = fn(),
}: {
  initialValue: string;
  chrome?: "default" | "minimal" | "document";
  compact?: boolean;
  imageUpload?: { organizationSlug: string; projectId?: string | null } | null;
  mentionConfig?: MarkdownMentionConfig | null;
  onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState(initialValue);

  return (
    <MarkdownEditor
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      chrome={chrome}
      compact={compact}
      imageUpload={imageUpload}
      mentionConfig={mentionConfig}
      ariaLabel="Markdown editor"
      placeholder="Write, or type / for blocks…"
    />
  );
}

const meta = {
  title: "Components/Markdown Editor",
  component: MarkdownEditor,
  render: (args) => (
    <div className="max-w-2xl p-6">
      <MarkdownEditorHost
        initialValue={typeof args.value === "string" ? args.value : sampleMarkdown}
        chrome={args.chrome}
        compact={args.compact}
        imageUpload={args.imageUpload}
        mentionConfig={args.mentionConfig}
      />
    </div>
  ),
  args: {
    value: sampleMarkdown,
    onChange: fn(),
    chrome: "default",
    compact: false,
    imageUpload: null,
  },
} satisfies Meta<typeof MarkdownEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Markdown editor" })).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Launch notes" })).toBeInTheDocument();
  },
};

export const WithImage: Story = {
  args: {
    value: markdownWithImage,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Markdown editor" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Launch banner" })).toBeInTheDocument();
  },
};

export const WithTable: Story = {
  args: {
    value: markdownWithTable,
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeInTheDocument();
    await expect(canvas.getByRole("cell", { name: "The last step" })).toBeInTheDocument();
  },
};

export const WithImageUpload: Story = {
  args: {
    value: markdownWithProxyImage,
    imageUpload: { organizationSlug: "acme", projectId: "proj_demo" },
  },
  parameters: {
    msw: {
      handlers: markdownEditorImageMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Markdown editor" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Insert image" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Story upload" })).toBeInTheDocument();
  },
};

export const MinimalChrome: Story = {
  args: {
    value: markdownWithImage,
    chrome: "minimal",
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Markdown editor" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Insert image" })).not.toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Launch banner" })).toBeInTheDocument();
  },
};

export const Preview: Story = {
  render: () => (
    <div className="max-w-2xl space-y-4 p-6">
      <MarkdownPreview value={markdownWithImage} />
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("img", { name: "Launch banner" })).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Campaign banner" })).toBeInTheDocument();
  },
};

export const SlashImageCommand: Story = {
  args: {
    value: "",
    imageUpload: null,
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
    await expect(dialog).toBeVisible();
  },
};

/** The slash list is taller than its popup, so it follows the highlighted option. */
export const SlashListKeyboard: Story = {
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
  args: { value: "", mentionConfig: longMentionConfig },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("textbox", { name: "Markdown editor" }));
    await userEvent.keyboard("@");
    await walkMenuWithArrowKeys("[data-markdown-mention-menu]");
  },
};
