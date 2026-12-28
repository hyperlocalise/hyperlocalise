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

import { RevisionDiffText } from "./changed-message-text";

const meta = {
  title: "CAT/Changed Message Text",
  component: RevisionDiffText,
} satisfies Meta<typeof RevisionDiffText>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithPlaceholders: Story = {
  args: {
    before: "Willkommen bei Acme, {name}",
    after: "Willkommen zurück bei Nova, {name}",
  },
};
