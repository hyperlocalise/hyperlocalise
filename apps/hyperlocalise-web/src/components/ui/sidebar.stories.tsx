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
import { FolderSimpleIcon } from "@phosphor-icons/react";
import { InboxIcon } from "@/components/ui/app-icons";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, waitFor } from "storybook/test";

import { Input } from "./input";
import { Box } from "./layout/box";
import { Text } from "./typography";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
} from "./sidebar";

const meta = {
  title: "UI/Sidebar",
  component: Sidebar,
  subcomponents: { SidebarMenuButton, SidebarMenuSubButton, SidebarTrigger },
  tags: ["autodocs"],
  // The panel is fixed to the screen, so on the documentation page it needs a frame of its own.
  parameters: { docs: { story: { inline: false, height: "480px" } } },
  args: { side: "start", variant: "sidebar", collapsible: "icon" },
  argTypes: { children: { control: false } },
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The page goes in `SidebarInset`. `SidebarTrigger` folds the sidebar to icons, or hides it. */
export const Default: Story = {
  render: (args) => (
    <SidebarProvider>
      <Sidebar {...args}>
        <SidebarHeader>
          <Input aria-label="Search projects" size="sm" placeholder="Search projects" />
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Projects</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton isActive>Inbox</SidebarMenuButton>
                  <SidebarMenuBadge>9+</SidebarMenuBadge>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton>Projects</SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton>Marketing site</SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuSkeleton showIcon />
                </SidebarMenuItem>
              </SidebarMenu>
              <SidebarMenuSub>
                <SidebarMenuSubItem>
                  <SidebarMenuSubButton href="#" isActive>
                    French review
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              </SidebarMenuSub>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarSeparator />
        <SidebarFooter>Signed in</SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <Box padding="3u">
          <SidebarTrigger />
          <Text size="small" tone="subtle">
            Inset content shows alongside the sidebar.
          </Text>
        </Box>
      </SidebarInset>
    </SidebarProvider>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Inbox")).toBeInTheDocument();
    await expect(canvas.getByText("9+")).toBeInTheDocument();
  },
};

/** The panel, its reserved space and its border all move to the right edge. */
export const RightToLeft: Story = {
  tags: ["!autodocs"],
  render: Default.render,
  globals: { direction: "rtl" },
  play: async ({ canvasElement }) => {
    const box = (slot: string) =>
      canvasElement.querySelector(`[data-slot="${slot}"]`)!.getBoundingClientRect();
    await waitFor(() => expect(document.documentElement.dir).toBe("rtl"));
    await expect(Math.round(box("sidebar-container").right)).toBe(
      document.documentElement.clientWidth,
    );
    // Allows for the 16px the canvas adds around a story.
    await expect(box("sidebar-inset").right).toBeLessThanOrEqual(
      box("sidebar-container").left + 17,
    );
  },
};

/** Folded to icons, each item is named by its tooltip, and a count sits on the icon. */
export const Narrow: Story = {
  render: () => (
    <SidebarProvider defaultOpen={false}>
      <Sidebar collapsible="icon">
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Workspace</SidebarGroupLabel>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton isActive tooltip="Inbox">
                  <InboxIcon weight="fill" />
                  <span>Inbox</span>
                </SidebarMenuButton>
                <SidebarMenuBadge appearance="dot" />
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton tooltip="Projects">
                  <FolderSimpleIcon />
                  <span>Projects</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>
      <SidebarInset>
        <Box padding="3u">
          <SidebarTrigger />
        </Box>
      </SidebarInset>
    </SidebarProvider>
  ),
  play: async ({ canvas }) => {
    const item = canvas.getByRole("button", { name: "Inbox" }).getBoundingClientRect();
    await expect([item.width, item.height]).toEqual([36, 36]);
    await expect(canvas.queryByText("Workspace")).not.toBeVisible();
  },
};
