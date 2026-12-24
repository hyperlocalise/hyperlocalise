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
import { CaretDownIcon, KeyIcon, MagnifyingGlassIcon } from "@phosphor-icons/react/ssr";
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
import { RemovableChip } from "./removable-chip";
import { Text } from "./typography";

const meta = {
  title: "UI/Input Group",
  component: InputGroup,
  subcomponents: { InputGroupAddon, InputGroupButton, InputGroupText },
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

/** `variant="ghost"` reads as text until it is used, for a value that is edited in place. */
export const Ghost: Story = {
  render: () => (
    <InputGroup variant="ghost" width="small">
      <InputGroupInput aria-label="Time zone" defaultValue="Sydney" />
      <InputGroupAddon align="inline-end">
        <CaretDownIcon />
      </InputGroupAddon>
    </InputGroup>
  ),
};

/** `overflow="scroll"` on the addon keeps room for the text however many values are chosen. */
export const ChosenValues: Story = {
  render: () => (
    <InputGroup>
      <InputGroupAddon overflow="scroll">
        <MagnifyingGlassIcon className="shrink-0" />
        {["checkout", "payment", "onboarding", "email", "settings", "billing"].map((tag) => (
          <RemovableChip key={tag} tone="neutral" removeLabel={`Remove ${tag}`} onRemove={() => {}}>
            {tag}
          </RemovableChip>
        ))}
      </InputGroupAddon>
      <InputGroupInput aria-label="Search strings" placeholder="Search" />
    </InputGroup>
  ),
  play: async ({ canvas }) => {
    const input = canvas.getByRole("textbox", { name: "Search strings" });
    await expect(input.getBoundingClientRect().width).toBeGreaterThan(100);
  },
};

/** `disabled` fades everything in the group. The field itself needs `disabled` too. */
export const Disabled: Story = {
  render: () => (
    <InputGroup disabled>
      <InputGroupAddon>
        <KeyIcon />
      </InputGroupAddon>
      <InputGroupInput aria-label="API key" disabled defaultValue="Set by your admin" />
    </InputGroup>
  ),
};

/** `multiline` lets the group grow with code of several lines. */
export const Multiline: Story = {
  render: () => (
    <InputGroup multiline>
      <Box padding="1.5u" flexSize="fill" overflow="scrollX">
        <Text font="mono" size="small" preserveWhitespace>
          {'{\n  "source": "en",\n  "targets": ["fr", "ja"]\n}'}
        </Text>
      </Box>
      <InputGroupAddon align="inline-end">
        <InputGroupButton>Copy</InputGroupButton>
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
