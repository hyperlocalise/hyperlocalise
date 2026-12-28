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
import { PlusIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { expect, waitFor, within } from "storybook/test";

import { Button } from "./button";
import { Box } from "./layout/box";
import { Rows } from "./layout/rows";
import { PageActions, PageActionsArea } from "./page-actions";
import { Text } from "./typography";

/** `PageHeader` puts its `actions` in one. Use it yourself when the buttons are in a toolbar. */
const meta = {
  title: "UI/Page Actions",
  component: PageActions,
  subcomponents: { PageActionsArea },
  tags: ["autodocs"],
  args: {
    children: [
      <Button key="import" variant="outline" size="compact">
        <UploadSimpleIcon data-icon="inline-start" />
        Import
      </Button>,
      <Button key="new" size="compact">
        <PlusIcon data-icon="inline-start" />
        New query
      </Button>,
    ],
  },
  render: (args) => (
    <PageActionsArea>
      <Rows spacing="2u">
        <PageActions {...args} />
        <Box border="standard" borderRadius="medium" padding="2u">
          <Text size="small">The list</Text>
        </Box>
      </Rows>
    </PageActionsArea>
  ),
} satisfies Meta<typeof PageActions>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** On a phone the buttons are in a bar at the bottom, and the last one takes the free room. */
export const OnPhones: Story = {
  tags: ["!autodocs"],
  globals: { viewport: { value: "mobile1", isRotated: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(
        canvas.getByRole("button", { name: "New query" }).closest("[data-slot=page-actions-bar]"),
      ).not.toBeNull(),
    );
    await expect(canvas.getAllByRole("button")).toHaveLength(2);
  },
};
