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
import { expect, userEvent, waitFor, within } from "storybook/test";

import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { StatusBadge, StatusMark, type StatusKind } from "./status-badge";
import { Text } from "./typography";

const meta = {
  title: "UI/StatusBadge",
  component: StatusBadge,
  tags: ["autodocs"],
  args: { status: "waiting", children: "Waiting for review" },
} satisfies Meta<typeof StatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

const KINDS: { status: StatusKind; meaning: string; names: string[] }[] = [
  { status: "queued", meaning: "Not started", names: ["Queued", "Draft", "Untranslated"] },
  { status: "running", meaning: "Moving", names: ["Running", "Processing"] },
  { status: "waiting", meaning: "Waits for a person", names: ["Needs review", "Not verified"] },
  { status: "problem", meaning: "Partly wrong", names: ["Partly imported", "Out of date"] },
  { status: "failed", meaning: "Went wrong", names: ["Failed", "Rejected"] },
  { status: "done", meaning: "Went well, or is on", names: ["Completed", "Live", "Connected"] },
  { status: "stopped", meaning: "Over or off", names: ["Cancelled", "Revoked", "Disabled"] },
];

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Waiting for review")).toBeVisible();
  },
};

/** Each kind has one color and one circle. The feature brings the word. */
export const Kinds: Story = {
  render: () => (
    <Rows spacing="1.5u">
      {KINDS.map(({ status, meaning, names }) => (
        <Row key={status} spacing="2u" alignY="center" wrap="wrap" constrainChildren={false}>
          <Text size="small" tone="subtle">
            {meaning}
          </Text>
          {names.map((name) => (
            <StatusBadge key={name} status={status}>
              {name}
            </StatusBadge>
          ))}
        </Row>
      ))}
    </Rows>
  ),
};

/** For narrow rows, such as the content editor's compact view. Say the status in `label`. */
export const Marks: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="center" constrainChildren={false}>
      {KINDS.map(({ status, names }) => (
        <StatusMark key={status} status={status} label={names[0]} />
      ))}
    </Row>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "Needs review" })).toBeVisible();
  },
};

/** With `maxWidth="full"`, a name that doesn't fit is cut and shows in full on hover. */
export const LongName: Story = {
  render: () => (
    <div className="w-32">
      <StatusBadge status="waiting" maxWidth="full">
        Wartet auf die Überprüfung durch eine zweite Person
      </StatusBadge>
    </div>
  ),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.hover(canvas.getByText(/Wartet auf/));
    const body = within(canvasElement.ownerDocument.body);
    await waitFor(() => expect(body.getAllByText(/zweite Person/)).toHaveLength(2));
  },
};
