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

import { Badge } from "./badge";
import { Button } from "./button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemHeader,
  ItemMedia,
  ItemTitle,
} from "./item";
import { Box } from "./layout/box";

const meta = {
  title: "UI/Item",
  component: Item,
  subcomponents: {
    ItemGroup,
    ItemMedia,
    ItemContent,
    ItemTitle,
    ItemDescription,
    ItemActions,
    ItemHeader,
    ItemFooter,
  },
  tags: ["autodocs"],
  args: { variant: "outline", size: "default" },
  argTypes: {
    variant: { control: "inline-radio", options: ["default", "outline", "muted"] },
    size: { control: "inline-radio", options: ["default", "sm", "xs"] },
    render: { control: false },
    children: { control: false },
  },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof Item>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Media, a title with a line about it, and actions at the end. */
export const Default: Story = {
  render: (args) => (
    <Item {...args}>
      <ItemMedia variant="icon">FR</ItemMedia>
      <ItemContent>
        <ItemTitle>French locale</ItemTitle>
        <ItemDescription>186 strings ready for reviewer approval.</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Badge variant="secondary">Ready</Badge>
      </ItemActions>
    </Item>
  ),
};

/** `muted` has a background in place of a border, and `xs` fits a menu or a side panel. */
export const Quiet: Story = {
  render: () => (
    <Item variant="muted" size="xs">
      <ItemContent>
        <ItemTitle>QA findings</ItemTitle>
      </ItemContent>
      <ItemActions>8 open</ItemActions>
    </Item>
  ),
};

/** `ItemGroup` is a list, so put each item in an `li`. `ItemHeader` and `ItemFooter` span the item. */
export const Group: Story = {
  render: () => (
    <ItemGroup divided>
      <li>
        <Item>
          <ItemContent>
            <ItemTitle>French locale</ItemTitle>
            <ItemDescription>186 strings ready for reviewer approval.</ItemDescription>
          </ItemContent>
        </Item>
      </li>
      <li>
        <Item size="sm">
          <ItemHeader>
            <ItemTitle>
              <Button variant="link" size="xs" render={<a href="#sync" />}>
                Provider sync
              </Button>
            </ItemTitle>
            <Button size="xs" variant="outline">
              Try again
            </Button>
          </ItemHeader>
          <ItemFooter>
            <ItemDescription>Last run completed 2 minutes ago.</ItemDescription>
          </ItemFooter>
        </Item>
      </li>
    </ItemGroup>
  ),
  play: async ({ canvas, userEvent }) => {
    const list = canvas.getByRole("list");
    const items = within(list).getAllByRole("listitem");
    await expect(items).toHaveLength(2);
    await expect(Array.from(list.children)).toEqual(items);

    const syncRow = within(items[1]!);
    const link = syncRow.getByRole("link", { name: "Provider sync" });
    const retry = syncRow.getByRole("button", { name: "Try again" });
    await expect(link).toHaveAttribute("href", "#sync");
    await userEvent.tab();
    await expect(link).toHaveFocus();
    await userEvent.tab();
    await expect(retry).toHaveFocus();
  },
};

/** `frame="outline"` puts the items in one box, for a short list beside other lists on a page. */
export const Framed: Story = {
  render: () => (
    <ItemGroup frame="outline">
      <li>
        <Item size="xs">
          <ItemContent>
            <ItemTitle lineClamp={2}>
              Translate the autumn campaign landing page, the emails and the push notifications for
              all European markets
            </ItemTitle>
            <ItemDescription size="xsmall">Translation, 12 languages</ItemDescription>
          </ItemContent>
          <ItemActions>
            <Badge variant="secondary">Running</Badge>
          </ItemActions>
        </Item>
      </li>
      <li>
        <Item size="xs">
          <ItemContent>
            <ItemTitle>Review release notes</ItemTitle>
            <ItemDescription size="xsmall">Review, French</ItemDescription>
          </ItemContent>
          <ItemActions>
            <Badge variant="secondary">Ready</Badge>
          </ItemActions>
        </Item>
      </li>
    </ItemGroup>
  ),
};
