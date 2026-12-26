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
import { WarningIcon, CheckCircleIcon, GitBranchIcon, XIcon } from "@phosphor-icons/react/ssr";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Badge } from "./badge";
import { Button } from "./button";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
import { SEMANTIC_INTENTS } from "./semantic-intent";
import { Text } from "./typography";

const badgeVariants = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "success",
  "warning",
  "link",
  "unsaved",
  "on-picture",
] as const;

const APPEARANCES = ["solid", "muted", "outline"] as const;

const meta = {
  title: "UI/Badge",
  component: Badge,
  tags: ["autodocs"],
  args: { children: "Needs review", variant: "secondary" },
  argTypes: {
    children: { control: "text" },
    variant: { control: "select", options: badgeVariants },
    intent: { control: "select", options: [undefined, ...SEMANTIC_INTENTS] },
    appearance: { control: "inline-radio", options: [undefined, ...APPEARANCES] },
    size: { control: "inline-radio", options: ["default", "sm", "xs"] },
    font: { control: "inline-radio", options: ["sans", "mono"] },
    weight: { control: "inline-radio", options: ["medium", "regular"] },
    capitalization: { control: "inline-radio", options: ["default", "capitalize", "uppercase"] },
    numeric: { control: "inline-radio", options: ["proportional", "tabular"] },
    maxWidth: { control: "inline-radio", options: [undefined, "full"] },
    multiline: { control: "boolean" },
    render: { control: false },
  },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One or two words. */
export const Default: Story = {};

/** `variant` for a tag, a count or a name. For a state, use `intent`. */
export const Variants: Story = {
  render: () => (
    <Row spacing="1.5u" wrap="wrap" alignY="center">
      {badgeVariants.map((variant) => (
        <Badge key={variant} variant={variant}>
          {variant}
        </Badge>
      ))}
    </Row>
  ),
};

/**
 * `intent` says what a state means. `muted` suits most places, and `solid` one badge that must stand
 * out. Color alone is not enough, so the words must say it too.
 */
export const Intents: Story = {
  render: () => (
    <Rows spacing="1.5u">
      {APPEARANCES.map((appearance) => (
        <Row key={appearance} spacing="1.5u" wrap="wrap">
          {SEMANTIC_INTENTS.map((intent) => (
            <Badge key={intent} intent={intent} appearance={appearance}>
              {intent}
            </Badge>
          ))}
        </Row>
      ))}
    </Rows>
  ),
  play: async ({ canvas }) => {
    for (const intent of SEMANTIC_INTENTS) {
      await expect(canvas.getAllByText(intent)).toHaveLength(3);
    }
  },
};

/** An icon at the start, with `data-icon` for the right padding. */
export const WithIcon: Story = {
  render: () => (
    <Row spacing="1.5u" wrap="wrap">
      <Badge intent="success" appearance="muted">
        <CheckCircleIcon data-icon="inline-start" />
        Synced
      </Badge>
      <Badge intent="destructive" appearance="muted">
        <WarningIcon data-icon="inline-start" />
        Blocked
      </Badge>
      <Badge variant="outline">
        <GitBranchIcon data-icon="inline-start" />
        main
      </Badge>
    </Row>
  ),
};

/** Pass a link to `render` when the badge leads somewhere. */
export const AsLink: Story = {
  render: () => (
    <Badge intent="info" appearance="muted" render={<a href="#details" />}>
      View sync details
    </Badge>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "View sync details" })).toHaveAttribute(
      "href",
      "#details",
    );
  },
};

/** `sm` beside a title and `xs` in a line of small text. */
export const Sizes: Story = {
  render: () => (
    <Row spacing="1.5u" alignY="center">
      <Badge variant="outline">Default</Badge>
      <Badge variant="outline" size="sm">
        Small
      </Badge>
      <Badge variant="outline" size="xs">
        Extra small
      </Badge>
    </Row>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Default")).toHaveStyle({ fontSize: "12px" });
    await expect(canvas.getByText("Small")).toHaveStyle({ fontSize: "11px" });
  },
};

/** For values as they arrive from an API, codes and counts. */
export const TextStyles: Story = {
  render: () => (
    <Row spacing="1.5u" wrap="wrap" alignY="center">
      <Badge variant="outline" weight="regular">
        Regular
      </Badge>
      <Badge intent="success" appearance="muted" capitalization="capitalize">
        completed
      </Badge>
      <Badge variant="outline" capitalization="uppercase">
        fr-ca
      </Badge>
      <Badge variant="secondary" font="mono">
        release/2026-12
      </Badge>
      <Badge variant="secondary" size="sm" numeric="tabular">
        128
      </Badge>
    </Row>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Regular")).toHaveStyle({ fontWeight: "400" });
    await expect(canvas.getByText("completed")).toHaveStyle({ textTransform: "capitalize" });
    await expect(canvas.getByText("fr-ca")).toHaveStyle({ textTransform: "uppercase" });
  },
};

const LONG_LABEL =
  "Inhaltsverwaltung und Übersetzungsautomatisierung für alle Projekte im Arbeitsbereich";

/** `maxWidth="full"` cuts a long label off, `multiline` lets it wrap. */
export const LongLabels: Story = {
  render: () => (
    <div className="w-80">
      <Rows spacing="1.5u" align="start">
        <Badge variant="secondary" maxWidth="full" data-testid="truncated">
          <Text tagName="span" lineClamp={1} size="inherit">
            {LONG_LABEL}
          </Text>
        </Badge>
        <Badge variant="secondary" multiline maxWidth="full" data-testid="wrapped">
          {LONG_LABEL}
        </Badge>
      </Rows>
    </div>
  ),
  play: async ({ canvas }) => {
    const truncated = canvas.getByTestId("truncated");
    const wrapped = canvas.getByTestId("wrapped");
    await expect(truncated.clientWidth).toBeLessThanOrEqual(truncated.parentElement!.clientWidth);
    await expect(truncated.offsetHeight).toBe(20);
    await expect(wrapped.offsetHeight).toBeGreaterThan(20);
  },
};

/** A chip with a remove button gets less padding at its end without a prop. */
export const WithRemoveButton: Story = {
  render: () => (
    <Badge variant="secondary">
      release/*
      <Button variant="ghost" size="icon-xs" shape="pill" aria-label="Remove release/*">
        <XIcon />
      </Button>
    </Badge>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("release/*")).toHaveStyle({ paddingInlineEnd: "4px" });
  },
};
