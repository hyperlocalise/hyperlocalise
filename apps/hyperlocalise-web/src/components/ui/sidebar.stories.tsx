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
import { expect, waitFor } from "storybook/test";

import { inboxUnreadBadgeClassName } from "@/components/app-shell/inbox-unread-badge";

import { Input } from "./input";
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
    <SidebarProvider className="min-h-[28rem] rounded-2xl border">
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
                  <SidebarMenuBadge className={inboxUnreadBadgeClassName}>9+</SidebarMenuBadge>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton>Projects</SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton variant="outline" size="sm">
                    Marketing site
                  </SidebarMenuButton>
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
      <SidebarInset className="p-6">
        <SidebarTrigger />
        <p className="mt-4 text-sm text-muted-foreground">
          Inset content shows alongside the sidebar.
        </p>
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
