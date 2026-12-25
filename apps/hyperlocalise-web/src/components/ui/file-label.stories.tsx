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
import { expect } from "storybook/test";

import { FileLabel } from "./file-label";
import { Box } from "./layout/box";
import { Row } from "./layout/row";
import { List, ListItem } from "./list";
import { StatusBadge } from "./status-badge";

const LONG_NAME =
  "Kampagnen 2026/Q3/Benachrichtigungseinstellungen und Datenschutzerkl\u00e4rung v12-final.docx";

const meta = {
  title: "UI/FileLabel",
  component: FileLabel,
  tags: ["autodocs"],
  args: { path: "apps/storefront/src/locales/en/checkout.json" },
  argTypes: {
    size: { control: "inline-radio", options: ["small", "medium", "large"] },
    render: { control: false },
    children: { control: false },
  },
} satisfies Meta<typeof FileLabel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Of many folders it shows the first, which says the part of the project, and the last. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "App text" })).toBeVisible();
    await expect(canvas.getByText("apps / \u2026 / en")).toBeVisible();
  },
};

/** A file that isn't in a folder has one line. */
export const NoFolder: Story = { args: { path: "a.md" } };

export const AsLink: Story = {
  args: { render: <a href="#file" /> },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "checkout.json" })).toBeVisible();
  },
};

/** What is at the end of the row keeps its place. The name gets shorter, in the middle. */
export const InNarrowRows: Story = {
  render: () => (
    <Box maxWidth="step">
      <List variant="divided">
        {[
          LONG_NAME,
          "legal/\u738b\u79c0\u82f1 \u5951\u7d04\u66f8.pdf",
          "mobile/ios/en.lproj/Localizable.strings",
        ].map((path) => (
          <ListItem key={path}>
            <Row spacing="1u" alignY="center">
              <FileLabel path={path} />
              <StatusBadge status="running">172 left</StatusBadge>
            </Row>
          </ListItem>
        ))}
      </List>
    </Box>
  ),
};
