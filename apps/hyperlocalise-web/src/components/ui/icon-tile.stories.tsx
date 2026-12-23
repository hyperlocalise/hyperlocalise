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
import { CheckIcon, FileTextIcon } from "@phosphor-icons/react/ssr";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { IconTile, type IconTileTone } from "./icon-tile";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";

const meta = {
  title: "UI/IconTile",
  component: IconTile,
  args: { children: <FileTextIcon className="size-4" /> },
} satisfies Meta<typeof IconTile>;

export default meta;
type Story = StoryObj<typeof meta>;

const TONES: IconTileTone[] = [
  "subtle",
  "content",
  "outline",
  "primary",
  "info",
  "success",
  "warning",
  "destructive",
  "category-1",
  "category-2",
  "category-4",
];

export const Overview: Story = {
  render: () => (
    <Rows spacing="2u">
      <Row spacing="1.5u" alignY="center">
        {TONES.map((tone) => (
          <IconTile key={tone} tone={tone}>
            <FileTextIcon className="size-4" />
          </IconTile>
        ))}
      </Row>
      <Row spacing="1.5u" alignY="center">
        {(["2xs", "xs", "sm", "md", "lg", "xl"] as const).map((size) => (
          <IconTile key={size} size={size} shape="circle">
            <FileTextIcon className="size-3.5" />
          </IconTile>
        ))}
        <IconTile size="sm" shape="circle" tone="primary" appearance="solid">
          <CheckIcon className="size-3.5" />
        </IconTile>
        <IconTile size="sm" shape="circle" tone="outline">
          2
        </IconTile>
      </Row>
    </Rows>
  ),
};

/** Without text beside it, the tile needs a label. */
export const Labelled: Story = {
  args: { label: "Glossary change" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "Glossary change" })).toBeInTheDocument();
  },
};
