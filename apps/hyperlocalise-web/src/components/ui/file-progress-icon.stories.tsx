"use client";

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

import type { FileProgress } from "./file-progress";
import { FileProgressIcon } from "./file-progress-icon";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { Text } from "./typography";

const STATES: Array<[string, FileProgress]> = [
  ["Picked", { state: "picked" }],
  ["Waiting", { state: "waiting" }],
  ["8%", { state: "sending", sent: 0.08 }],
  ["68%", { state: "sending", sent: 0.68 }],
  ["Finishing", { state: "finishing" }],
  ["Uploaded", { state: "done" }],
  ["Couldn't upload", { state: "failed" }],
];

const meta = {
  title: "UI/FileProgressIcon",
  component: FileProgressIcon,
  tags: ["autodocs"],
  args: { path: "messages.po", progress: { state: "sending", sent: 0.4 } },
} satisfies Meta<typeof FileProgressIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The outline fills with the bytes that were sent. */
export const Default: Story = {};

/** Every state takes the same room, so a row never moves. Words beside the icon say it too. */
export const States: Story = {
  render: ({ path }) => (
    <Rows spacing="1u">
      {STATES.map(([label, progress]) => (
        <Row key={label} spacing="1.5u" alignY="center">
          <FileProgressIcon path={path} progress={progress} />
          <Text size="small">{label}</Text>
        </Row>
      ))}
    </Rows>
  ),
  play: async ({ canvasElement }) => {
    const icons = [...canvasElement.querySelectorAll("[data-slot=file-progress-icon]")];
    await expect(icons).toHaveLength(STATES.length);
    for (const icon of icons) {
      await expect(icon.getBoundingClientRect()).toMatchObject({ width: 40, height: 40 });
    }
  },
};
