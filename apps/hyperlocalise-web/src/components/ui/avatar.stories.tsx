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
import { Text } from "./typography";
import { PersonAvatar } from "./person-avatar";
import { expect } from "storybook/test";

import {
  Avatar,
  AvatarBadge,
  AvatarFallback,
  AvatarGroup,
  AvatarGroupCount,
  AvatarImage,
} from "./avatar";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";

const PHOTO = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#c7d2fe"/><circle cx="20" cy="15" r="7" fill="#4338ca"/><path d="M6 40a14 14 0 0 1 28 0" fill="#4338ca"/></svg>',
)}`;

const SIZES = ["2xs", "xs", "sm", "md", "default", "lg"] as const;

// Without this the table also lists every HTML attribute.
const OWN_PROPS = ["size", "shape", "identity", "tone", "src", "alt", "children"];

const meta = {
  title: "UI/Avatar",
  component: Avatar,
  subcomponents: { AvatarImage, AvatarFallback, AvatarBadge, AvatarGroup, AvatarGroupCount },
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  args: { size: "default", shape: "circle" },
  argTypes: {
    size: { control: "inline-radio", options: SIZES },
    children: { control: false },
  },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The photo, with initials until it loads or when there is none. */
export const Default: Story = {
  render: (args) => (
    <Avatar {...args}>
      <AvatarImage src={PHOTO} alt="Mina Chen" />
      <AvatarFallback identity="user-mina">MC</AvatarFallback>
    </Avatar>
  ),
};

/** The initials follow the size. With `identity`, a person has the same color everywhere. */
export const Sizes: Story = {
  render: () => (
    <Row spacing="2u" alignY="center">
      {SIZES.map((size) => (
        <Avatar key={size} size={size}>
          <AvatarFallback identity="user-linh">LT</AvatarFallback>
        </Avatar>
      ))}
    </Row>
  ),
};

/** `shape="square"` is for a project, or another thing with a logo. */
export const Square: Story = {
  render: () => (
    <Row spacing="2u" alignY="center">
      {(["xs", "default"] as const).map((size) => (
        <Avatar key={size} size={size} shape="square">
          <AvatarFallback tone="category2">W</AvatarFallback>
        </Avatar>
      ))}
    </Row>
  ),
};

/** `AvatarBadge` is a dot in the corner, for someone who is here now. */
export const WithBadge: Story = {
  render: () => (
    <Avatar>
      <AvatarFallback identity="user-linh">LT</AvatarFallback>
      <AvatarBadge />
    </Avatar>
  ),
};

/** A few people, then how many more there are. */
export const Group: Story = {
  render: () => (
    <Rows spacing="2u">
      {(["xs", "sm", "default", "lg"] as const).map((size) => (
        <AvatarGroup key={size}>
          <Avatar size={size}>
            <AvatarFallback identity="user-linh">LT</AvatarFallback>
          </Avatar>
          <Avatar size={size}>
            <AvatarFallback identity="user-sam">SK</AvatarFallback>
          </Avatar>
          <AvatarGroupCount>+3</AvatarGroupCount>
        </AvatarGroup>
      ))}
    </Rows>
  ),
  play: async ({ canvas }) => {
    const [extraSmall] = canvas.getAllByText("+3");
    await expect(extraSmall?.offsetWidth).toBe(20);
  },
};

/** `PersonAvatar` is the avatar for someone: their picture, or initials in their own color. */
export const People: Story = {
  render: () => (
    <Rows spacing="1u">
      {["Linh Tran", "Sam Keller"].map((name) => (
        <Row key={name} spacing="1u" alignY="center">
          <PersonAvatar userId={name} name={name} />
          <Text>{name}</Text>
        </Row>
      ))}
    </Rows>
  ),
};
