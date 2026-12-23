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
import { CheckIcon } from "@phosphor-icons/react";
import { expect } from "storybook/test";

import { Button } from "../button";
import { Box } from "./box";
import { Column } from "./column";
import { Columns } from "./columns";
import { Grid } from "./grid";
import { Row } from "./row";
import { Rows } from "./rows";
import { Text } from "../typography";

const meta = {
  title: "UI/Layout",
  component: Box,
} satisfies Meta<typeof Box>;

export default meta;
type Story = StoryObj<typeof meta>;

function Cell({ children }: { children: string }) {
  return (
    <Box padding="1u" background="muted" border="standard" borderRadius="standard">
      {children}
    </Box>
  );
}

export const Overview: Story = {
  render: () => (
    <Rows spacing="3u">
      <Box padding="2u" background="surface" border="standard" borderRadius="large">
        <Rows spacing="1u">
          <Box>Padding, background, and radius come from Box props.</Box>
          <Box>Layout components do not accept className.</Box>
        </Rows>
      </Box>
      <Rows spacing="1u">
        <Cell>Rows stack vertically</Cell>
        <Cell>with token spacing</Cell>
      </Rows>
      <Row spacing="1u" alignX="spaceBetween" alignY="center">
        <Cell>Row is horizontal</Cell>
        <Cell>spaceBetween</Cell>
      </Row>
      <Columns spacing="2u">
        <Column width="1/3">
          <Cell>1/3</Cell>
        </Column>
        <Column width="2/3">
          <Cell>2/3</Cell>
        </Column>
      </Columns>
      <Columns spacing="1u">
        <Column width="content">
          <Cell>content</Cell>
        </Column>
        <Column width="fluid">
          <Cell>fluid</Cell>
        </Column>
      </Columns>
      <Grid columns={3} spacing="1u">
        <Cell>Grid 1</Cell>
        <Cell>Grid 2</Cell>
        <Cell>Grid 3</Cell>
        <Cell>Grid 4</Cell>
        <Cell>Grid 5</Cell>
        <Cell>Grid 6</Cell>
      </Grid>
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Rows stack vertically")).toBeInTheDocument();
    await expect(canvas.getByText("1/3")).toBeInTheDocument();
    await expect(canvas.getByText("Grid 1")).toBeInTheDocument();
  },
};

export const BoxPadding: Story = {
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

/** Fixed, shared and content-sized columns. They stack on narrow screens. */
export const GridColumnWidths: Story = {
  render: () => (
    <Rows spacing="2u">
      <Grid columns={{ base: 1, small: ["10rem", "fill", "auto"] }} spacing="1u" alignY="center">
        <Cell>10rem</Cell>
        <Cell>fill</Cell>
        <Cell>auto</Cell>
      </Grid>
      <Grid columns={{ base: 1, large: ["2fr", { min: "14rem", max: "1fr" }] }} spacing="1u">
        <Cell>2fr</Cell>
        <Cell>14rem to 1fr</Cell>
      </Grid>
    </Rows>
  ),
};

export const GridSpacing: Story = {
  render: () => (
    <Rows spacing="3u">
      <Grid columns={3} spacing="0.5u">
        <Cell>0.5u</Cell>
        <Cell>0.5u</Cell>
        <Cell>0.5u</Cell>
      </Grid>
      <Grid columns={3} spacing="2u">
        <Cell>2u</Cell>
        <Cell>2u</Cell>
        <Cell>2u</Cell>
      </Grid>
      <Grid columns={3} spacingX="3u" spacingY="1u">
        <Cell>X 3u / Y 1u</Cell>
        <Cell>X 3u / Y 1u</Cell>
        <Cell>X 3u / Y 1u</Cell>
      </Grid>
    </Rows>
  ),
};

/** Resize the viewport to see long labels wrap with the same token gaps. */
export const WrappingGroups: Story = {
  render: () => (
    <Rows spacing="3u" alignX="start">
      <Row spacing="1u" wrap="wrap" width="content" alignX="start" alignY="center">
        <Cell>Inhaltsverwaltung und Übersetzungsautomatisierung</Cell>
        <Cell>Demnächst verfügbar</Cell>
        <Cell>Gestion de contenu et automatisation des traductions</Cell>
      </Row>
      <Row spacing="2u" width="content" alignX="center" alignY="center">
        <Cell>Content width</Cell>
        <Cell>Group</Cell>
      </Row>
      <Box display="flex" spacing="1u" alignX="start" alignY="center">
        Box uses the same spacing, alignX, and alignY vocabulary.
      </Box>
    </Rows>
  ),
};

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

export const ResponsiveColumns: Story = {
  render: () => (
    <Grid columns={{ base: 1, small: 2, medium: 3, large: 4 }} spacing="1u">
      <Cell>Grid 1</Cell>
      <Cell>Grid 2</Cell>
      <Cell>Grid 3</Cell>
      <Cell>Grid 4</Cell>
      <Cell>Grid 5</Cell>
    </Grid>
  ),
};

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

export const FractionalSpacing: Story = {
  render: () => (
    <Rows spacing="2u">
      <Columns spacing="0">
        <Column width="1/2">
          <Cell>One half</Cell>
        </Column>
        <Column width="1/2">
          <Cell>One half</Cell>
        </Column>
      </Columns>
      <Columns spacing="1.5u">
        <Column width="1/3">
          <Cell>One third</Cell>
        </Column>
        <Column width="2/3">
          <Cell>Two thirds</Cell>
        </Column>
      </Columns>
      <div className="[--spacing:0.5rem]">
        <Columns spacing="1.5u">
          <Column width="1/3">
            <Cell>One third</Cell>
          </Column>
          <Column width="2/3">
            <Cell>Two thirds</Cell>
          </Column>
        </Columns>
      </div>
    </Rows>
  ),
};

export const SmallStepsAndRadius: Story = {
  render: () => (
    <Rows spacing="2u">
      {(["0.25u", "0.5u", "0.75u", "1u", "1.25u"] as const).map((spacing) => (
        <Row key={spacing} spacing={spacing} data-testid={spacing}>
          <Cell>{spacing}</Cell>
          <Cell>{spacing}</Cell>
        </Row>
      ))}
      <Box padding="1.25u" background="surface" border="standard" borderRadius="medium">
        Medium radius
      </Box>
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByTestId("0.25u")).toHaveStyle({ columnGap: "2px" });
    await expect(canvas.getByTestId("0.75u")).toHaveStyle({ columnGap: "6px" });
    await expect(canvas.getByText("Medium radius")).toHaveStyle({ borderRadius: "8px" });
  },
};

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

export const RowCollapses: Story = {
  render: () => (
    <Row spacing="1.5u" alignX="spaceBetween" alignY="center" collapseBelow="medium">
      <Cell>Side by side from the medium breakpoint</Cell>
      <Cell>Stacked below it</Cell>
    </Row>
  ),
  play: async ({ canvas }) => {
    const row = canvas.getByText("Stacked below it").closest('[data-slot="row"]') as HTMLElement;
    const wide = window.matchMedia("(min-width: 768px)").matches;
    await expect(row).toHaveStyle({ flexDirection: wide ? "row" : "column" });
  },
};

export const RowsInsideRows: Story = {
  render: () => (
    <Box maxWidth="form">
      <Row spacing="2u" alignX="spaceBetween" alignY="center">
        <Row spacing="1u" width="auto" minWidth="0" alignY="center">
          <Cell>Key</Cell>
          <Text tagName="span" size="small" lineClamp={1} data-testid="long-key">
            checkout.payment.confirmation.summary.pay_button.accessibility_label_for_screen_readers
          </Text>
        </Row>
        <Row spacing="1u" width="auto" data-testid="actions">
          <Cell>Edit</Cell>
        </Row>
      </Row>
    </Box>
  ),
  play: async ({ canvas }) => {
    const key = canvas.getByTestId("long-key");
    await expect(key.scrollWidth).toBeGreaterThan(key.clientWidth);
    await expect(canvas.getByTestId("actions").clientWidth).toBeLessThan(200);
  },
};

export const WrapWithoutConstrainingChildren: Story = {
  render: () => (
    <Row spacing="1u" wrap="wrap" constrainChildren={false}>
      <Text tagName="span" size="small" lineClamp={1}>
        A label that stays on one line
      </Text>
      <Cell>Next to it</Cell>
    </Row>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("A label that stays on one line")).toHaveStyle({
      whiteSpace: "nowrap",
    });
  },
};

export const TextStyles: Story = {
  render: () => (
    <Rows spacing="2u">
      <Row tagName="p" spacing="1u" alignY="center" textSize="small" textTone="subtle">
        <CheckIcon aria-hidden />
        All changes saved
      </Row>
      <Box border="standard" borderRadius="panel" padding="4u" textSize="small" textAlign="center">
        No jobs yet
      </Box>
    </Rows>
  ),
};

export const InsideButton: Story = {
  render: () => (
    <Rows tagName="section" spacing="1u">
      <ul>
        <Row tagName="li" spacing="1u" alignY="center">
          <button type="button">
            <Rows tagName="span" spacing="0.5u">
              <Text tagName="span" size="small" weight="medium">
                Homepage
              </Text>
              <Text tagName="span" size="xsmall" tone="subtle">
                12 strings left
              </Text>
            </Rows>
          </button>
        </Row>
      </ul>
    </Rows>
  ),
};

export const SingleSideBordersAndPanels: Story = {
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

export const GroupAtTheEnd: Story = {
  render: () => (
    <Row spacing="1.5u" spacingY="1u" wrap="wrap" alignY="center" constrainChildren={false}>
      <Text size="small">12 languages</Text>
      <Text size="small">3 need review</Text>
      <Row spacing="1u" width="auto" pushToEnd>
        <Button size="sm" variant="outline">
          Export
        </Button>
        <Button size="sm">Add language</Button>
      </Row>
    </Row>
  ),
};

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

/** Labels line up at 4rem. The buttons move under the field when it would get narrower than 12rem. */
export const ColumnLengths: Story = {
  render: () => (
    <Rows spacing="1u">
      {["Viewport", "Text"].map((label) => (
        <Row key={label} spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          <Column width="4rem" alignY="center" textSize="xsmall" textTone="subtle">
            {label}
          </Column>
          <Column minWidth="12rem">
            <Cell>At least 12rem wide</Cell>
          </Column>
          <Cell>Moves down when space runs out</Cell>
        </Row>
      ))}
    </Rows>
  ),
};
