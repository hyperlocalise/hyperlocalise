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
import type { ReactNode } from "react";

import { Button } from "./button";
import { Grid } from "./layout/grid";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { type LayoutSpace } from "./layout/tokens";
import { Section } from "./section";
import { Text, Title } from "./typography";

/** How type and space go together. The rules and their reasons are in `DESIGN.md`. */
const meta = {
  title: "UI/Composition",
  tags: ["autodocs"],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function Pair({ use, children }: { use: string; children: ReactNode }) {
  return (
    <Grid columns={["12rem", "fill"]} spacing="3u" alignY="center">
      <Text size="small" tone="subtle">
        {use}
      </Text>
      {children}
    </Grid>
  );
}

/** Each title has one partner and one gap. Pick a row, and don't mix two. */
export const TypePairs: Story = {
  render: () => (
    <Rows spacing="4u">
      <Pair use="Page, 4px">
        <Rows spacing="0.5u">
          <Title tagName="h1" typographyRole="page-title">
            Spring release
          </Title>
          <Text size="small" tone="subtle">
            Checkout and homepage in twelve languages.
          </Text>
        </Rows>
      </Pair>
      <Pair use="Section, 4px">
        <Rows spacing="0.5u">
          <Title tagName="h2" typographyRole="section-title">
            Languages
          </Title>
          <Text size="small" tone="subtle">
            What this project is translated into.
          </Text>
        </Rows>
      </Pair>
      <Pair use="Card, dialog or sheet, 4px">
        <Rows spacing="0.5u">
          <Title tagName="h3" typographyRole="card-title">
            Project glossary
          </Title>
          <Text size="small" tone="subtle">
            Terms that every language shares.
          </Text>
        </Rows>
      </Pair>
      <Pair use="Group in a section or form, 2px">
        <Rows spacing="0.25u">
          <Title tagName="h3" typographyRole="group-title">
            Checks
          </Title>
          <Text size="small" tone="subtle">
            What has to pass before review.
          </Text>
        </Rows>
      </Pair>
      <Pair use="Row in a list or table, 2px">
        <Rows spacing="0.25u">
          <Text size="small" weight="medium">
            Checkout strings
          </Text>
          <Text size="xsmall" tone="subtle">
            Updated 2 hours ago
          </Text>
        </Rows>
      </Pair>
      <Pair use="Group in a side panel, 8px">
        <Rows spacing="1u">
          <Text size="small" tone="subtle">
            Reviewer
          </Text>
          <Text size="small">Ana Silva</Text>
        </Rows>
      </Pair>
      <Pair use="Number on a card, 8px">
        <Rows spacing="1u">
          <Text size="xsmall" weight="medium" tone="subtle">
            Words left
          </Text>
          <Text numeric="tabular" weight="semibold" className="text-3xl leading-none">
            1,248
          </Text>
        </Rows>
      </Pair>
    </Rows>
  ),
};

const STEPS: { spacing: LayoutSpace; pixels: number; use: string }[] = [
  { spacing: "0.25u", pixels: 2, use: "The lines of one row" },
  { spacing: "0.5u", pixels: 4, use: "A title and its description" },
  { spacing: "1u", pixels: 8, use: "The parts of one control or row" },
  { spacing: "1.5u", pixels: 12, use: "Dense lists and the content editor" },
  { spacing: "2u", pixels: 16, use: "Fields, a title and its content, inside a small card" },
  { spacing: "3u", pixels: 24, use: "Groups in a section, inside a large card" },
  { spacing: "4u", pixels: 32, use: "Sections of a page" },
];

/** The seven steps for features. Closer things belong together. */
export const SpacingSteps: Story = {
  render: () => (
    <Rows spacing="2u">
      {STEPS.map(({ spacing, pixels, use }) => (
        <Grid key={spacing} columns={["4rem", "6rem", "fill"]} spacing="2u" alignY="center">
          <Text size="small" font="mono">
            {spacing}
          </Text>
          <Row spacing={spacing}>
            <span className="size-4 rounded-sm bg-primary" />
            <span className="size-4 rounded-sm bg-primary" />
          </Row>
          <Text size="small">
            {pixels}px. {use}
          </Text>
        </Grid>
      ))}
    </Rows>
  ),
};

function Field({ name, value }: { name: string; value: string }) {
  return (
    <Rows spacing="0.25u">
      <Text size="small" weight="medium">
        {name}
      </Text>
      <Text size="small" tone="subtle">
        {value}
      </Text>
    </Rows>
  );
}

/** The space around a group is at least twice the space inside it, so the groups show without lines. */
export const SpaceByRelation: Story = {
  render: () => (
    <Grid columns={{ base: 1, medium: 2 }} spacing="4u">
      <Section title="Do" description="24px between groups, 8px inside.">
        <Rows spacing="3u">
          <Section level="group" title="Saving">
            <Field name="Delay" value="2 seconds" />
          </Section>
          <Section level="group" title="Checks">
            <Field name="Longest translation" value="120 characters" />
          </Section>
        </Rows>
      </Section>
      <Section title="Don't" description="The same space everywhere.">
        <Rows spacing="1u">
          <Section level="group" title="Saving">
            <Field name="Delay" value="2 seconds" />
          </Section>
          <Section level="group" title="Checks">
            <Field name="Longest translation" value="120 characters" />
          </Section>
        </Rows>
      </Section>
    </Grid>
  ),
};

/** One solid button says what to do next. The other actions stay quieter. */
export const OneSolidButton: Story = {
  render: () => (
    <Grid columns={{ base: 1, medium: 2 }} spacing="4u">
      <Section title="Do">
        <Row spacing="1u" width="content">
          <Button size="sm" variant="outline">
            Export
          </Button>
          <Button size="sm" variant="outline">
            Add language
          </Button>
          <Button size="sm">Create job</Button>
        </Row>
      </Section>
      <Section title="Don't">
        <Row spacing="1u" width="content">
          <Button size="sm">Export</Button>
          <Button size="sm">Add language</Button>
          <Button size="sm">Create job</Button>
        </Row>
      </Section>
    </Grid>
  ),
};
