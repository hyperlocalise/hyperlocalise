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

import { ReconnectHint } from "./reconnect-hint";

const meta = {
  title: "Packages/Integrations/Browsing integrations/Reconnect hint",
  component: ReconnectHint,
  args: { name: "Loops" },
} satisfies Meta<typeof ReconnectHint>;

export default meta;

export const Default: StoryObj<typeof meta> = {};
