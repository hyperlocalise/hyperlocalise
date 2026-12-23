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
import { MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "./input-group";
import { Kbd } from "./kbd";
import { Box } from "./layout/box";

const meta = {
  title: "UI/Input Group",
  component: InputGroup,
  tags: ["autodocs"],
  args: { size: "default" },
  argTypes: {
    size: { control: "inline-radio", options: ["compact", "sm", "default", "lg"] },
    children: { control: false },
  },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof InputGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An icon before the text and a hint after it, inside one border. */
export const Default: Story = {
  render: (args) => (
    <InputGroup {...args}>
      <InputGroupAddon align="inline-start">
        <MagnifyingGlassIcon />
      </InputGroupAddon>
      <InputGroupInput aria-label="Search strings" placeholder="Search source strings" />
      <InputGroupAddon align="inline-end">
        <Kbd>⌘</Kbd>
        <Kbd>K</Kbd>
      </InputGroupAddon>
    </InputGroup>
  ),
  play: async ({ canvas, userEvent }) => {
    const input = canvas.getByLabelText("Search strings");
    await userEvent.type(input, "checkout");
    await expect(input).toHaveValue("checkout");
  },
};

/** One action on the text, such as Connect or Copy. */
export const WithButton: Story = {
  render: () => (
    <InputGroup>
      <InputGroupInput aria-label="Repository" defaultValue="github.com/acme/web" />
      <InputGroupAddon align="inline-end">
        <InputGroupButton>Connect</InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  ),
};

/** Several lines, with a bar above or below them for a title or for actions. */
export const WithTextarea: Story = {
  render: () => (
    <InputGroup>
      <InputGroupAddon align="block-start">
        <InputGroupText>Reviewer instructions</InputGroupText>
      </InputGroupAddon>
      <InputGroupTextarea
        aria-label="Reviewer instructions"
        defaultValue="Preserve ICU placeholders."
      />
    </InputGroup>
  ),
};
