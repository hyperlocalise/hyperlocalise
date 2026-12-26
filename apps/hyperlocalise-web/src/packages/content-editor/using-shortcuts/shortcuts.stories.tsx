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

import { Row } from "@/components/ui/layout/row";

import { ContentEditorEditorShortcutHintBar } from "./shortcut-hint-bar";
import { ContentEditorShortcutHint } from "./shortcut-hints";
import { ContentEditorEditorShortcutKbd } from "./shortcut-kbd";

const meta = {
  title: "Packages/Content editor/Using shortcuts/Shortcuts",
  component: ContentEditorEditorShortcutKbd,
  args: { shortcut: "findContext", isMac: true },
} satisfies Meta<typeof ContentEditorEditorShortcutKbd>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Mac: Story = {};

export const Windows: Story = { args: { isMac: false } };

/** Appears while someone holds the modifier key. */
export const Hint: Story = {
  render: ({ shortcut }) => (
    <Row spacing="1u">
      Find context
      <ContentEditorShortcutHint shortcut={shortcut} />
    </Row>
  ),
};

/** Under the editor, unless someone turns it off in the shortcuts dialog. */
export const HintBar: Story = {
  render: ({ isMac }) => <ContentEditorEditorShortcutHintBar isMac={isMac} />,
};
