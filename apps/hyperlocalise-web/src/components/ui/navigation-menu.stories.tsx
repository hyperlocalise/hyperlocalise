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
import { expect, screen } from "storybook/test";

import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLabel,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "./navigation-menu";

// Without this the table also lists every HTML attribute.
const OWN_PROPS = ["align", "surface", "hideBelow", "current", "href", "children"];

const meta = {
  title: "UI/Navigation Menu",
  component: NavigationMenu,
  subcomponents: {
    NavigationMenuList,
    NavigationMenuItem,
    NavigationMenuTrigger,
    NavigationMenuContent,
    NavigationMenuLink,
    NavigationMenuLabel,
  },
  tags: ["autodocs"],
  parameters: { controls: { include: OWN_PROPS }, docs: { controls: { include: OWN_PROPS } } },
  argTypes: { children: { control: false } },
} satisfies Meta<typeof NavigationMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A trigger opens a panel of links. An item can also be one link. */
export const Default: Story = {
  render: (args) => (
    <NavigationMenu {...args}>
      <NavigationMenuList>
        <NavigationMenuItem>
          <NavigationMenuTrigger>Projects</NavigationMenuTrigger>
          <NavigationMenuContent>
            <div className="grid w-72 gap-1">
              <NavigationMenuLabel href="#">All projects</NavigationMenuLabel>
              <NavigationMenuLink href="#">Mobile checkout</NavigationMenuLink>
              <NavigationMenuLink href="#">Marketing site</NavigationMenuLink>
            </div>
          </NavigationMenuContent>
        </NavigationMenuItem>
        <NavigationMenuItem>
          <NavigationMenuLink href="#" current>
            Review queue
          </NavigationMenuLink>
        </NavigationMenuItem>
      </NavigationMenuList>
    </NavigationMenu>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Projects" }));
    await expect(await screen.findByRole("link", { name: "Marketing site" })).toBeInTheDocument();
  },
};

/** `surface="dark"` is for a bar over a dark picture. The panel it opens looks the same as always. */
export const OnDarkPicture: Story = {
  args: { surface: "dark" },
  render: (args) => (
    <div className="rounded-2xl bg-navy p-4">
      <NavigationMenu {...args}>
        <NavigationMenuList>
          <NavigationMenuItem>
            <NavigationMenuTrigger>Product</NavigationMenuTrigger>
            <NavigationMenuContent>
              <NavigationMenuLink href="#">Content editor</NavigationMenuLink>
            </NavigationMenuContent>
          </NavigationMenuItem>
          <NavigationMenuItem>
            <NavigationMenuLink href="#">Pricing</NavigationMenuLink>
          </NavigationMenuItem>
        </NavigationMenuList>
      </NavigationMenu>
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    const bar = canvas.getByRole("link", { name: "Pricing" });
    await userEvent.click(canvas.getByRole("button", { name: "Product" }));
    const inPanel = await screen.findByRole("link", { name: "Content editor" });
    await expect(getComputedStyle(inPanel).color).not.toBe(getComputedStyle(bar).color);
  },
};
