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
import { expect, screen, waitFor, userEvent } from "storybook/test";

import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { Shortcut, ShortcutHint } from "./shortcut";
import { ShortcutHost } from "./shortcut-host";
import { SHORTCUT_PRIORITY } from "./shortcut-store";
import { useShortcutGroup } from "./use-shortcut-group";

const meta = {
  title: "UI/Shortcuts",
  component: Shortcut,
  subcomponents: { ShortcutHint },
  tags: ["autodocs"],
  args: { keys: "mod+k", all: false },
  argTypes: { keys: { control: "text" } },
} satisfies Meta<typeof Shortcut>;

export default meta;
type Story = StoryObj<typeof meta>;

/** `mod` is ⌘ on a Mac and Ctrl elsewhere. */
export const Default: Story = {};

/** One press, either of two, and one key after another. */
export const Keys: Story = {
  render: () => (
    <Row spacing="3u" alignY="center">
      <Shortcut keys="mod+k" />
      <Shortcut keys="mod+/ ?" all />
      <Shortcut keys="g>i" />
    </Row>
  ),
};

function DemoPage() {
  useShortcutGroup({
    id: "page",
    label: "This page",
    priority: SHORTCUT_PRIORITY.page,
    shortcuts: [
      { id: "save", label: "Save", keys: "mod+s", run: () => {} },
      { id: "next", label: "Next row", keys: "j alt+arrowdown", run: () => {} },
    ],
  });
  useShortcutGroup({
    id: "go-to",
    label: "Go to",
    priority: SHORTCUT_PRIORITY.goTo,
    shortcuts: [
      { id: "inbox", label: "Inbox", keys: "g>i", run: () => {} },
      { id: "projects", label: "Projects", keys: "g>p", run: () => {} },
    ],
  });
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button className="relative">
            Save
            <ShortcutHint keys="mod+s" />
          </Button>
        }
      />
      <TooltipContent>
        Save
        <Shortcut keys="mod+s" />
      </TooltipContent>
    </Tooltip>
  );
}

/** Press ? for the list. Hold Ctrl or ⌘ for the badge on the button. */
export const List: Story = {
  render: () => (
    <>
      <ShortcutHost />
      <DemoPage />
    </>
  ),
  play: async () => {
    await userEvent.keyboard("{Shift>}?{/Shift}");
    await waitFor(() =>
      expect(screen.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible(),
    );
  },
};
