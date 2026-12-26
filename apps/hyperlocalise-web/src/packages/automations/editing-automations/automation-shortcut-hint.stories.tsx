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
import { useEffect, type ReactNode } from "react";
import { expect } from "storybook/test";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { shortcutStore } from "@/components/ui/shortcuts/shortcut-store";

import {
  AutomationShortcutAffordance,
  ShortcutHintAnchor,
  VisualWorkflowCanvasShortcutHints,
} from "./automation-shortcut-hint";

/** As if someone holds Ctrl or Cmd. */
function KeyHeld({ children }: { children: ReactNode }) {
  useEffect(() => {
    shortcutStore.setRevealed(true);
    return () => shortcutStore.setRevealed(false);
  }, []);
  return children;
}

const meta = {
  title: "Packages/Automations/Editing automations/Shortcut hints",
  component: ShortcutHintAnchor,
  tags: ["autodocs"],
  args: { shortcut: "save", children: <Button>Save</Button> },
} satisfies Meta<typeof ShortcutHintAnchor>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Holding Ctrl or Cmd shows the shortcut under its button. */
export const Default: Story = {
  render: (args) => (
    <KeyHeld>
      <ShortcutHintAnchor {...args} />
    </KeyHeld>
  ),
};

/** Says which key shows the hints, and opens the list of shortcuts. */
export const Affordance: Story = {
  render: () => <AutomationShortcutAffordance />,
};

/** What the keys do on the workflow's canvas. */
export const OnTheCanvas: Story = {
  render: () => (
    <KeyHeld>
      <Box position="relative" height="full">
        <VisualWorkflowCanvasShortcutHints />
      </Box>
    </KeyHeld>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("note")).toBeInTheDocument();
  },
};
