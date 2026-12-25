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

import { ContentEditorMessagePreview } from "./message-preview";

const meta = {
  title: "Packages/Strings/Showing messages/Message Preview",
  component: ContentEditorMessagePreview,
  args: { message: "Hi {name}, your export is ready" },
} satisfies Meta<typeof ContentEditorMessagePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const GlossaryTerms: Story = {
  args: {
    message: "Open the dashboard to see your export",
    highlightTokens: ["Dashboard", "export"],
    highlightStatus: "glossary",
    highlightWholeTerm: true,
  },
};

export const QaProblem: Story = {
  args: {
    message: "Öffne das Dashbord",
    highlightTokens: ["Dashbord"],
    highlightStatus: "fail",
  },
};

export const Markdown: Story = {
  args: { message: "Read [our guide](https://example.com/guide) **before** you start" },
};
