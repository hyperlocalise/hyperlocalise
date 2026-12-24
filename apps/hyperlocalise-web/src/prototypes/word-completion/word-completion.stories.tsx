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

import { markContentEditorFirstRunSeen } from "@/components/content-editor/workspace/store/content-editor-guidance-store.fixture";

import { WordCompletionPrototype } from "./harness";

const meta = {
  title: "Prototypes/Word completion",
  component: WordCompletionPrototype,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  beforeEach: () => markContentEditorFirstRunSeen(),
} satisfies Meta<typeof WordCompletionPrototype>;

export default meta;

export const Picker: StoryObj<typeof meta> = {};
