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
import { Badge } from "./badge";
import { Button } from "./button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./card";
import { Box } from "./layout/box";
import { Grid } from "./layout/grid";

const meta = {
  title: "UI/Card",
  component: Card,
  subcomponents: { CardHeader, CardTitle, CardDescription, CardAction, CardContent, CardFooter },
  tags: ["autodocs"],
  args: { size: "default" },
  argTypes: { children: { control: false } },
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A title, what it is about, and one action at the end. */
export const Default: Story = {
  render: (args) => (
    <Box maxWidth="form">
      <Card {...args}>
        <CardHeader>
          <CardTitle tagName="h2">Mobile checkout</CardTitle>
          <CardDescription>
            French, German, and Japanese translations are in review.
          </CardDescription>
          <CardAction>
            <Badge variant="secondary">Active</Badge>
          </CardAction>
        </CardHeader>
        <CardContent>128 strings and 8 open issues.</CardContent>
        <CardFooter>
          <Button size="sm">Open project</Button>
        </CardFooter>
      </Card>
    </Box>
  ),
};

/** `size="sm"` for several cards close together, or a card in a side panel. */
export const Small: Story = {
  render: () => (
    <Grid columns={{ base: 1, small: 2 }} spacing="2u">
      {["Phrase", "Crowdin"].map((provider) => (
        <Card key={provider} size="sm">
          <CardHeader>
            <CardTitle tagName="h2">{provider} memory</CardTitle>
            <CardDescription>Read-only entries synced from {provider}.</CardDescription>
          </CardHeader>
        </Card>
      ))}
    </Grid>
  ),
};
