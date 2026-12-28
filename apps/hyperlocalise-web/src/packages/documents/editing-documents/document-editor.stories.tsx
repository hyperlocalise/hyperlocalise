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
import { expect, fireEvent, fn, screen, userEvent, waitFor } from "storybook/test";

import { Box } from "@/components/ui/layout/box";

import { DocumentEditor } from "./document-editor";

const GUIDE = `# Set up your team

Invite people first, then give each one a role.

## Before you start

- You need the owner role
- Have everyone's email address ready

> [!TIP]
> You can change a role at any time.

| Role | Can do |
| --- | --- |
| Owner | Everything |
| Translator | Translate and comment |

## Next steps

Read [the guide to roles](https://example.com/roles).`;

const MDX = `# Set up your team

<Card title="Roles" href="/roles" />

<Note title="Good to know">
  You can change a role at any time.
</Note>`;

const meta = {
  title: "Packages/Documents/Editing documents/Document Editor",
  component: DocumentEditor,
  tags: ["autodocs"],
  argTypes: {
    value: { control: false },
    selectionAi: { control: false },
    flaggedBlocks: { control: false },
  },
  decorators: [
    (Story) => (
      <Box padding="3u">
        <Story />
      </Box>
    ),
  ],
  args: {
    value: GUIDE,
    syntax: "markdown",
    editable: true,
    ariaLabel: "Translated document",
    onChange: fn(),
  },
} satisfies Meta<typeof DocumentEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Markdown with a heading, a list, a tip and a table. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Set up your team" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("table")).toBeInTheDocument();
  },
};

/** Components with text show as cards that can be edited. Others show as code. */
export const Mdx: Story = {
  args: { value: MDX, syntax: "mdx" },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Note")).toBeInTheDocument();
    await expect(canvas.getByText("You can change a role at any time.")).toBeInTheDocument();
  },
};

/** `editable={false}` for people who may only read. */
export const ReadOnly: Story = {
  args: { editable: false },
  play: async ({ canvas }) => {
    const text = await canvas.findByLabelText("Translated document");
    await expect(text).toHaveAttribute("contenteditable", "false");
  },
};

/** An empty document says how to start. */
export const Empty: Story = {
  args: { value: "" },
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText("Translated document")).toBeInTheDocument();
  },
};

/** Typing / lists the blocks to add. */
export const AddBlock: Story = {
  tags: ["!autodocs"],
  args: { value: "", onTranslateBlock: fn() },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByLabelText("Translated document"));
    await userEvent.keyboard("/");
    const option = await screen.findByRole("option", { name: /^Heading 1/ });
    await waitFor(() => expect(option).toBeVisible());
  },
};

/** The block menu says when the source has nothing for a block, instead of doing nothing. */
export const NothingToTranslate: Story = {
  args: {
    value: "```sh\nnpm i hyperlocalise\n```",
    onTranslateBlock: fn(),
    canTranslateBlock: () => false,
  },
  play: async ({ args, canvas }) => {
    const block = await canvas.findByText("npm i hyperlocalise");
    const { x, y } = block.getBoundingClientRect();
    await fireEvent.mouseMove(block, { clientX: x + 4, clientY: y + 4 });
    // `userEvent` would first move the pointer to 0, 0, away from the block.
    await fireEvent.click(
      await canvas.findByRole("button", { name: "Drag to move, or click for options" }),
    );
    const item = await screen.findByRole("menuitem", {
      name: /Translate block.*Nothing to translate/,
    });
    await waitFor(() => expect(item).toBeVisible());
    await expect(item).toHaveAttribute("aria-disabled", "true");
    await expect(args.onTranslateBlock).not.toHaveBeenCalled();
  },
};
