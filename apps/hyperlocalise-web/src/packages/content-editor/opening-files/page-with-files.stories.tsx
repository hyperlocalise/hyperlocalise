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
import { useState } from "react";
import { expect, userEvent } from "storybook/test";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";

import { ContentEditorPageBody } from "./page-with-files";

function PageWithFiles() {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div className="h-dvh">
      <ContentEditorPageBody
        sidebar={
          <Box padding="2u">
            <Text>The list of files</Text>
          </Box>
        }
        sidebarCollapsed={collapsed}
        onSidebarCollapsedChange={setCollapsed}
      >
        <Button variant="outline" onClick={() => setCollapsed(!collapsed)}>
          {collapsed ? "Show files" : "Hide files"}
        </Button>
      </ContentEditorPageBody>
    </div>
  );
}

const meta = {
  title: "Packages/Content editor/Opening files/Page with files",
  component: PageWithFiles,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof PageWithFiles>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Hide files" }));
    await expect(canvas.getByText("The list of files").closest("[inert]")).not.toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Show files" }));
    await expect(canvas.getByText("The list of files").closest("[inert]")).toBeNull();
  },
};
