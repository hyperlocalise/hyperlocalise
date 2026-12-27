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
import { expect } from "storybook/test";

import { Button } from "./button";
import { FadingLine } from "./fading-line";
import { Rows } from "./layout/rows";

const meta = {
  title: "UI/Fading line",
  component: FadingLine,
  tags: ["autodocs"],
  args: { lineKey: "search", children: "Searching hero.title" },
} satisfies Meta<typeof FadingLine>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The first line is there at once. */
export const Default: Story = {};

const LINES = ["Searching hero.title", "Reading homepage.json", "Creating translation jobs"];

/** A new line fades in where the old one was. */
export const Changing: Story = {
  render: function Changing() {
    const [index, setIndex] = useState(0);
    return (
      <Rows spacing="2u" align="start">
        <FadingLine lineKey={LINES[index]!}>{LINES[index]}</FadingLine>
        <Button size="sm" variant="outline" onClick={() => setIndex((index + 1) % LINES.length)}>
          Next line
        </Button>
      </Rows>
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Next line" }));
    await expect(canvas.getByText("Reading homepage.json")).toBeInTheDocument();
  },
};
