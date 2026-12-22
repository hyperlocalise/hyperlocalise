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
import { Button, buttonVariants } from "./button";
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

const meta = {
  title: "UI/Item",
  component: Item,
} satisfies Meta<typeof Item>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <ItemGroup divided className="max-w-xl p-6">
      <li>
        <Item variant="default">
          <ItemMedia variant="icon">FR</ItemMedia>
          <ItemContent>
            <ItemTitle>French locale</ItemTitle>
            <ItemDescription>186 strings ready for reviewer approval.</ItemDescription>
          </ItemContent>
          <ItemActions>
            <Badge variant="secondary">Ready</Badge>
          </ItemActions>
        </Item>
      </li>
      <li>
        <Item variant="outline" size="sm">
          <ItemHeader>
            <ItemTitle>
              <a className={buttonVariants({ variant: "link", size: "xs" })} href="#sync">
                Provider sync
              </a>
            </ItemTitle>
            <Button size="xs" variant="outline">
              Retry
            </Button>
          </ItemHeader>
          <ItemFooter>
            <ItemDescription>Last run completed 2 minutes ago.</ItemDescription>
          </ItemFooter>
        </Item>
      </li>
      <li>
        <Item variant="muted" size="xs">
          <ItemContent>
            <ItemTitle>QA findings</ItemTitle>
          </ItemContent>
          <ItemActions>8 open</ItemActions>
        </Item>
      </li>
    </ItemGroup>
  ),
  play: async ({ canvas, userEvent }) => {
    const list = canvas.getByRole("list");
    const items = within(list).getAllByRole("listitem");
    await expect(items).toHaveLength(3);
    await expect(Array.from(list.children)).toEqual(items);

    const syncRow = within(items[1]!);
    const link = syncRow.getByRole("link", { name: "Provider sync" });
    const retry = syncRow.getByRole("button", { name: "Retry" });
    await expect(link).toHaveAttribute("href", "#sync");
    await userEvent.tab();
    await expect(link).toHaveFocus();
    await userEvent.tab();
    await expect(retry).toHaveFocus();
  },
};
