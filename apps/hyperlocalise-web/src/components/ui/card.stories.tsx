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
import Link from "next/link";
import { expect } from "storybook/test";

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
import { Text } from "./typography";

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

/** `background="muted"` and `spacing` cover small cards in a set, so callers never restyle one. */
export const MutedWithSpacing: Story = {
  render: () => (
    <Box maxWidth="form">
      <Card size="sm" background="muted">
        <CardContent spacing="1.5u">
          <Text weight="medium">Search engines</Text>
          <Text tone="subtle">Mentioned in 42% of answers</Text>
        </CardContent>
      </Card>
    </Box>
  ),
  play: async ({ canvas }) => {
    const first = canvas.getByText("Search engines");
    const second = canvas.getByText("Mentioned in 42% of answers");
    const gap = second.getBoundingClientRect().top - first.getBoundingClientRect().bottom;
    await expect(Math.round(gap)).toBe(12);
  },
};

/** `height="fill"` lines up the bottom edges of cards in one row. */
export const FillHeight: Story = {
  render: () => (
    <Box maxWidth="article">
      <Grid columns={2} spacing="2u">
        <Box>
          <Card height="fill" data-testid="short">
            <CardHeader>
              <CardTitle>Glossary</CardTitle>
            </CardHeader>
          </Card>
        </Box>
        <Box>
          <Card height="fill" data-testid="tall">
            <CardHeader>
              <CardTitle>Translation memory</CardTitle>
              <CardDescription>
                Earlier translations that match a new string are suggested in the editor.
              </CardDescription>
            </CardHeader>
          </Card>
        </Box>
      </Grid>
    </Box>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId("short").offsetHeight).toBe(
      canvas.getByTestId("tall").offsetHeight,
    );
  },
};

/** A card that is the whole content of a link shows a hover color; the link owns the focus ring. */
export const Interactive: Story = {
  render: () => (
    <Box maxWidth="form">
      <Link href="#template">
        <Card size="sm" background="muted" interactive>
          <CardHeader>
            <CardTitle>Translate new strings</CardTitle>
            <CardDescription>Runs when a pull request adds strings.</CardDescription>
          </CardHeader>
        </Card>
      </Link>
    </Box>
  ),
  play: async ({ canvas }) => {
    const link = canvas.getByRole("link", { name: /Translate new strings/ });
    await expect(link.querySelector('[data-slot="card"]')).toHaveClass("hover:bg-accent-muted");
  },
};
