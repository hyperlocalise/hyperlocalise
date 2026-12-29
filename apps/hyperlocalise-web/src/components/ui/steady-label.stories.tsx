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
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import { Button } from "./button";
import { Row } from "./layout/row";
import { SteadyLabel } from "./steady-label";

const meta = {
  title: "UI/Steady Label",
  component: SteadyLabel,
  args: { children: ["Show source", "Show translation"], shown: 0 },
} satisfies Meta<typeof SteadyLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

function Toggle() {
  const [shown, setShown] = useState(0);
  return (
    <Row spacing="1u">
      <Button variant="outline" onClick={() => setShown(1 - shown)}>
        <SteadyLabel shown={shown}>{["Show source", "Show translation"]}</SteadyLabel>
      </Button>
      <Button>Approve</Button>
    </Row>
  );
}

export const InAButton: Story = {
  render: () => <Toggle />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const before = canvas.getByRole("button", { name: "Approve" }).getBoundingClientRect().x;
    await userEvent.click(canvas.getByRole("button", { name: "Show source" }));
    await canvas.findByRole("button", { name: "Show translation" });
    await expect(canvas.getByRole("button", { name: "Approve" }).getBoundingClientRect().x).toBe(
      before,
    );
  },
};
