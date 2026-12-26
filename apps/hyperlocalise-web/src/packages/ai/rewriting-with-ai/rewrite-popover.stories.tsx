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
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { useState, type ComponentProps } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { sampleAiCost } from "@/components/ui/ai-cost.fixture";
import { Box } from "@/components/ui/layout/box";

import { SmallAiCostsContext } from "@/packages/ai/pricing-small-actions/small-ai-costs";

import { RewritePopover } from "./rewrite-popover";
import type { MarkdownSelectionAiConfig } from "./rewriting-with-ai.types";

const config: MarkdownSelectionAiConfig = {
  sourceLocale: "en",
  targetLocale: "de",
  request: async () => ({
    suggestion: "Lade zuerst dein Team ein.",
    reasoning: "Shorter, and closer to how people speak.",
  }),
};

/** An editor with its text selected, and the button that opens the popover. */
function SelectedText({ config }: { config: MarkdownSelectionAiConfig }) {
  const [open, setOpen] = useState(false);
  const editor = useEditor({
    extensions: [StarterKit, Markdown],
    content: "Bitte lade zuerst die Mitglieder deines Teams ein.",
    contentType: "markdown",
    immediatelyRender: false,
    editorProps: { attributes: { "aria-label": "Translation" } },
    onCreate: ({ editor: created }) => {
      created.commands.selectAll();
    },
  });

  return (
    <Box padding="3u">
      <EditorContent editor={editor} />
      {editor ? (
        <RewritePopover editor={editor} config={config} open={open} onOpenChange={setOpen} />
      ) : null}
    </Box>
  );
}

type PopoverArgs = ComponentProps<typeof RewritePopover>;

const meta = {
  title: "Packages/AI/Rewriting with AI/Rewrite Popover",
  component: RewritePopover,
  tags: ["autodocs"],
  args: { config },
  argTypes: {
    editor: { control: false },
    config: { control: false },
    open: { control: false },
  },
  render: (args) => <SelectedText config={args.config} />,
} satisfies Meta<PopoverArgs>;

export default meta;
type Story = StoryObj<PopoverArgs>;

async function ask(action: string) {
  await userEvent.click(await screen.findByRole("button", { name: "Ask" }));
  await userEvent.click(await screen.findByRole("button", { name: action }));
}

/** Press Ask to choose what AI should do with the selected text. */
export const Default: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Ask" }));
    const popover = await screen.findByRole("dialog", { name: "Ask" });
    await waitFor(() => expect(popover).toBeVisible());
  },
};

export const Suggestion: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas }) => {
    await ask("Shorten");
    await expect(await screen.findByText("Lade zuerst dein Team ein.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Replace" }));
    await expect(canvas.getByLabelText("Translation")).toHaveTextContent(
      "Lade zuerst dein Team ein.",
    );
  },
};

export const Working: Story = {
  tags: ["!autodocs"],
  args: { config: { ...config, request: () => new Promise(() => {}) } },
  play: async () => {
    await ask("Shorten");
    await expect(await screen.findByText("Reviewing the selected text…")).toBeInTheDocument();
  },
};

export const Failed: Story = {
  tags: ["!autodocs"],
  args: { config: { ...config, request: () => Promise.reject(new Error("offline")) } },
  play: async () => {
    await ask("Shorten");
    await expect(await screen.findByRole("alert")).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  },
};

/** Trying again wouldn't help, so there is no button for it. */
export const OutOfCredits: Story = {
  tags: ["!autodocs"],
  args: {
    config: {
      ...config,
      request: () => Promise.reject(new Error("refused")),
      getErrorMessage: () => "You have no AI credits left.",
    },
  },
  play: async () => {
    await ask("Shorten");
    await expect(await screen.findByText("You have no AI credits left.")).toBeInTheDocument();
    await expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  },
};

/** The list says what one request costs. */
export const WithCost: Story = {
  decorators: [
    (Story) => (
      <SmallAiCostsContext value={{ passage: sampleAiCost(0.004) }}>
        <Story />
      </SmallAiCostsContext>
    ),
  ],
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Ask" }));
    await waitFor(() => expect(screen.getByText("Uses under $0.01 of AI credit")).toBeVisible());
  },
};
