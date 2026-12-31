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
import { expect, within } from "storybook/test";

import { FloatingNotice } from "./floating-notice";
import { Box } from "./layout/box";
import { Rows } from "./layout/rows";
import { Progress } from "./progress";
import { Text, Title } from "./typography";

const meta = {
  title: "UI/FloatingNotice",
  component: FloatingNotice,
  tags: ["autodocs"],
  args: {
    label: "Uploads",
    children: (
      <Box padding="2u">
        <Rows spacing="1u">
          <Title tagName="h2" typographyRole="card-title">
            Uploads
          </Title>
          <Text size="xsmall" tone="subtle">
            2 of 5 uploaded
          </Text>
          <Progress value={40} aria-label="2 of 5 uploaded" size="medium" />
        </Rows>
      </Box>
    ),
  },
} satisfies Meta<typeof FloatingNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It stays in the corner while people scroll the page, and stands in the page on a phone. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("region", { name: "Uploads" })).toBeVisible();
  },
};
