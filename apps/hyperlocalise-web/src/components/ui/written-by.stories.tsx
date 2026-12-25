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
import { expect, within } from "storybook/test";

import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { PersonAvatar } from "./person-avatar";
import { Text } from "./typography";
import { WrittenBy, type Writer } from "./written-by";

const WRITERS: Writer[] = ["ai", "aiEdited", "memory", "person", "import"];

const meta = {
  title: "UI/WrittenBy",
  component: WrittenBy,
  tags: ["autodocs"],
  args: { writer: "ai" },
  argTypes: { writer: { control: "inline-radio", options: WRITERS } },
} satisfies Meta<typeof WrittenBy>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The icon is found first, and the word confirms it. */
export const Default: Story = {};

/** One icon, one color and one word for each, on every screen. */
export const Writers: Story = {
  render: () => (
    <Rows spacing="1.5u">
      {WRITERS.map((writer) => (
        <Text key={writer} size="small">
          <WrittenBy writer={writer} />
        </Text>
      ))}
    </Rows>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const word of ["AI", "AI, edited", "Translation memory", "Person", "Import"]) {
      await expect(canvas.getByText(word)).toBeVisible();
    }
  },
};

/** Someone who approves AI text did not write it, so name them and the writer separately. */
export const SavedBySomeoneElse: Story = {
  render: () => (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} textSize="small">
      <PersonAvatar name="Linh Tran" userId="user-linh" size="xs" />
      Linh Tran
      <WrittenBy writer="ai" />
    </Row>
  ),
};
