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

import { Box } from "./box";
import { Cell } from "./cell.story-view";
import { Rows } from "./rows";
import { layoutSpaces } from "./tokens";

const meta = {
  title: "UI/Layout/Box",
  component: Box,
  tags: ["autodocs"],
  args: {
    children: "12 languages are ready to publish",
    padding: "2u",
    background: "surface",
    border: "standard",
    borderRadius: "large",
  },
  argTypes: {
    alignItems: { table: { disable: true } },
    justifyContent: { table: { disable: true } },
    gap: { table: { disable: true } },
    textColor: { table: { disable: true } },
    children: { control: "text" },
    padding: { control: "select", options: layoutSpaces },
    paddingX: { control: "select", options: layoutSpaces },
    paddingY: { control: "select", options: layoutSpaces },
  },
} satisfies Meta<typeof Box>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A card, a strip or a page edge. Spacing comes in steps: `1u` is 8px. */
export const Default: Story = {};

/** `1u` inside rows, `2u` for cards and `3u` for panels. */
export const Padding: Story = {
  render: () => (
    <Rows spacing="2u">
      <Box padding="1u" background="muted" borderRadius="standard">
        padding 1u
      </Box>
      <Box padding="2u" background="muted" borderRadius="standard">
        padding 2u
      </Box>
      <Box padding="3u" background="muted" borderRadius="standard">
        padding 3u
      </Box>
    </Rows>
  ),
};

/** A base and breakpoints let the edges of a page grow with the screen. */
export const ResponsivePadding: Story = {
  render: () => (
    <Box
      data-testid="page-edge"
      border="standard"
      paddingX={{ base: "1.5u", small: "2u", large: "3u" }}
      paddingY="1u"
    >
      <Cell>The padding at the sides grows with the screen</Cell>
    </Box>
  ),
  play: async ({ canvas }) => {
    const large = window.matchMedia("(min-width: 1024px)").matches;
    const small = window.matchMedia("(min-width: 640px)").matches;
    await expect(canvas.getByTestId("page-edge")).toHaveStyle({
      paddingInlineStart: large ? "24px" : small ? "16px" : "12px",
      paddingBlockStart: "8px",
    });
  },
};

/** A border on one side divides the parts of a panel. */
export const Borders: Story = {
  render: () => (
    <Box border="standard" borderRadius="panel" overflow="hidden">
      <Box padding="2u" border="bottom" data-testid="header">
        Header
      </Box>
      <Box padding="2u" overflow="scrollX">
        Wide content scrolls sideways
      </Box>
      <Box padding="2u" border="top">
        Footer
      </Box>
    </Box>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId("header")).toHaveStyle({
      borderTopWidth: "0px",
      borderBottomWidth: "1px",
    });
  },
};

/** `faint` is for lines and cards inside another bordered area, so the borders do not compete. */
export const FaintLinesAndFills: Story = {
  render: () => (
    <Box border="standard" borderRadius="large" padding="2u">
      <Rows spacing="2u">
        <Box border="bottom" borderTone="faint" paddingBottom="1u">
          Quiet divider
        </Box>
        <Box background="faint" borderRadius="panel" padding="2u">
          Quiet card
        </Box>
        <Box border="start" borderTone="faint" paddingStart="2u">
          Quiet line at the start
        </Box>
      </Rows>
    </Box>
  ),
};

/** The tints behind a status, and `primary` for a selection. */
export const StatusTints: Story = {
  render: () => (
    <Rows spacing="1u">
      {(["primary", "info", "positive", "warn", "critical"] as const).map((tone) => (
        <Box key={tone} background={tone} borderRadius="medium" padding="1.5u" textSize="small">
          {tone}
        </Box>
      ))}
    </Rows>
  ),
};

/** `flexSize="fill"` lets the body take the space that is left, so it scrolls under a fixed header. */
export const ScrollablePane: Story = {
  render: () => (
    <div className="flex h-80 flex-col">
      <Box
        display="flex"
        flexDirection="column"
        flexSize="fill"
        overflow="hidden"
        centered
        width="full"
        maxWidth="form"
        background="surface"
        border="standard"
        borderRadius="large"
      >
        <Box tagName="header" flexSize="fixed" background="muted" padding="2u">
          Source strings
        </Box>
        <Box
          flexSize="fill"
          overflow="scrollY"
          padding="2u"
          role="region"
          aria-label="Source strings"
          tabIndex={0}
        >
          <Rows spacing="1u">
            {Array.from({ length: 18 }, (_, index) => (
              <Cell key={index}>{`Source string ${index + 1}`}</Cell>
            ))}
          </Rows>
        </Box>
      </Box>
    </div>
  ),
};

/** `tagName` picks the element, and `maxWidth` with `centered` places a page. */
export const SemanticContainers: Story = {
  render: () => (
    <Box
      tagName="main"
      aria-labelledby="layout-page-title"
      padding="3u"
      centered
      maxWidth="article"
    >
      <Rows tagName="article" aria-labelledby="layout-page-title" spacing="2u">
        <h1 id="layout-page-title">Semantic layout containers</h1>
        <Box tagName="section" aria-label="Article content">
          Native tags retain layout tokens.
        </Box>
      </Rows>
    </Box>
  ),
};
