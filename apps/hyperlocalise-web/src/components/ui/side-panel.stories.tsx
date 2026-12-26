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
import { useState } from "react";
import { expect, waitFor } from "storybook/test";

import { Button } from "./button";
import { Box } from "./layout/box";
import { Grid } from "./layout/grid";
import { Rows } from "./layout/rows";
import { SidePanel } from "./side-panel";
import { Text } from "./typography";

const meta = {
  title: "UI/SidePanel",
  component: SidePanel,
  tags: ["autodocs"],
  args: { label: "Details", open: true, onClose: () => {}, children: null },
  argTypes: { children: { control: false } },
} satisfies Meta<typeof SidePanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Below 1024px it slides over the page: from the side, or from the bottom on a phone. */
export const Default: Story = {
  render: function Render(args) {
    const [open, setOpen] = useState(true);
    return (
      <Grid columns={{ base: 1, large: ["fill", "20rem"] }} spacing="2u">
        <Rows spacing="2u" align="start">
          <Text size="small">The page.</Text>
          <Button variant="outline" onClick={() => setOpen(!open)}>
            Show details
          </Button>
        </Rows>
        <SidePanel {...args} open={open} onClose={() => setOpen(false)}>
          <Box padding="2u">
            <Text size="small">Translated by the agent, 84 strings.</Text>
          </Box>
        </SidePanel>
      </Grid>
    );
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.ownerDocument.body).toHaveTextContent("84 strings"));
  },
};
