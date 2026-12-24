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
import { expect } from "storybook/test";

import { Rows } from "./layout/rows";
import { MessageChip } from "./message-chip";
import { Text } from "./typography";

const meta = {
  title: "UI/Message Chip",
  component: MessageChip,
  tags: ["autodocs"],
  args: { kind: "variable", children: "{name}" },
} satisfies Meta<typeof MessageChip>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A variable is purple, a plural or select block pink, a tag teal. None of them is a status. */
export const Kinds: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Text>
        Hi <MessageChip kind="variable">{"{name}"}</MessageChip>,{" "}
        <MessageChip kind="tag">{"<b>"}</MessageChip>
        <MessageChip kind="variable">{"{count}"}</MessageChip>
        <MessageChip kind="tag">{"</b>"}</MessageChip> files are ready
      </Text>
      <Text>
        <MessageChip kind="form">{"{count, plural, one {# file} other {# files}}"}</MessageChip>
      </Text>
      <Text>
        Read{" "}
        <MessageChip kind="tag" hint='<a href="/guide">'>
          HT#1
        </MessageChip>
        our guide
      </Text>
    </Rows>
  ),
};

/** Red only when the translation lacks it, or the source doesn't have it. */
export const Problems: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <Text>
        Open{" "}
        <MessageChip kind="variable" problem="missingFromTranslation">
          {"{file}"}
        </MessageChip>
      </Text>
      <Text>
        Öffne{" "}
        <MessageChip kind="variable" problem="notInSource">
          {"{datei}"}
        </MessageChip>
      </Text>
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Missing in the translation")).toBeInTheDocument();
    await expect(canvas.getByText("Not in the source")).toBeInTheDocument();
  },
};
