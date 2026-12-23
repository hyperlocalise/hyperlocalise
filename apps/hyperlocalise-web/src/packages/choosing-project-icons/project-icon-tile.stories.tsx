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

import { Row } from "@/components/ui/layout/row";

import { PROJECT_ICON_COLORS } from "./project-icon";
import { ProjectIconGlyph, ProjectIconTile } from "./project-icon-tile";

const meta = {
  title: "Packages/Choosing project icons/Project Icon Tile",
  component: ProjectIconTile,
  args: { icon: { type: "icon", name: "rocket", color: "mint" } },
} satisfies Meta<typeof ProjectIconTile>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Icon: Story = {};

export const Emoji: Story = {
  args: { icon: { type: "emoji", emoji: "🍣", color: "peach" } },
};

export const Sizes: Story = {
  render: (args) => (
    <Row spacing="1u" alignY="center">
      <ProjectIconTile {...args} size="xs" />
      <ProjectIconTile {...args} size="sm" />
      <ProjectIconTile {...args} size="md" />
      <ProjectIconTile {...args} size="lg" />
    </Row>
  ),
};

export const Colors: Story = {
  render: () => (
    <Row spacing="1u" wrap="wrap">
      {PROJECT_ICON_COLORS.map((color) => (
        <ProjectIconTile key={color} icon={{ type: "icon", name: "globe", color }} />
      ))}
    </Row>
  ),
};

/** Without the tile, for a place that has its own background. */
export const GlyphOnly: Story = {
  render: (args) => <ProjectIconGlyph icon={args.icon} className="size-6" />,
};
