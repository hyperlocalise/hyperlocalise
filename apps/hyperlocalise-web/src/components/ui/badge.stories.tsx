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
import { Box } from "./layout/box";
import { Row } from "./layout/row";
import { Rows } from "./layout/rows";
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
] as const;

import { SEMANTIC_INTENTS } from "./semantic-intent";

const meta = {
  title: "UI/Badge",
  component: Badge,
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex max-w-3xl flex-col gap-8 p-6">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">Variants</h2>
        <div className="flex flex-wrap items-center gap-3">
          {badgeVariants.map((variant) => (
            <Badge key={variant} variant={variant}>
              {variant}
            </Badge>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-muted-foreground">States</h2>
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="success">
            <CheckCircleIcon data-icon="inline-start" />
            Synced
          </Badge>
          <Badge variant="outline">
            <GitBranchIcon data-icon="inline-start" />
            main
          </Badge>
          <Badge variant="destructive">
            <WarningIcon data-icon="inline-start" />
            Blocked
          </Badge>
          <Badge variant="warning">
            <WarningIcon data-icon="inline-start" />
            Needs review
          </Badge>
        </div>
      </section>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Synced")).toHaveAttribute("data-slot", "badge");
  },
};

function BadgeIntentMatrix() {
  return (
    <div className="flex flex-col gap-6 bg-background p-6 text-foreground">
      {(["solid", "muted", "outline"] as const).map((appearance) => (
        <section key={appearance} className="flex flex-col gap-3">
          <h2 className="text-sm font-medium">{appearance}</h2>
          <div className="flex flex-wrap gap-3">
            {SEMANTIC_INTENTS.map((intent) => (
              <Badge key={intent} intent={intent} appearance={appearance}>
                <CheckCircleIcon data-icon="inline-start" />
                {intent}
              </Badge>
            ))}
          </div>
        </section>
      ))}
      <Badge intent="info" appearance="muted" render={<a href="#details" />}>
        View sync details
      </Badge>
    </div>
  );
}

export const LightIntentMatrix: Story = {
  globals: { theme: "light" },
  render: () => <BadgeIntentMatrix />,
  play: async ({ canvas }) => {
    for (const intent of SEMANTIC_INTENTS) {
      await expect(canvas.getAllByText(intent)).toHaveLength(3);
    }
    await expect(canvas.getByRole("link", { name: "View sync details" })).toHaveAttribute(
      "href",
      "#details",
    );
  },
};

export const DarkIntentMatrix: Story = {
  ...LightIntentMatrix,
  globals: { theme: "dark" },
};

export const ThemeComparison: Story = {
  render: () => (
    <div className="grid gap-4 lg:grid-cols-2">
      {(["light", "dark"] as const).map((theme) => (
        <section key={theme} className={`${theme} rounded-lg bg-background text-foreground`}>
          <h2 className="px-6 pt-6 text-base font-medium capitalize">{theme}</h2>
          <BadgeIntentMatrix />
        </section>
      ))}
    </div>
  ),
};

export const SizeAndFont: Story = {
  render: () => (
    <div className="flex flex-wrap items-center gap-3 p-6">
      <Badge variant="outline">Default</Badge>
      <Badge variant="outline" size="sm">
        Small
      </Badge>
      <Badge intent="info" appearance="muted" size="sm">
        Beta
      </Badge>
      <Badge variant="secondary" font="mono">
        fr-CA
      </Badge>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Default")).toHaveStyle({ fontSize: "12px" });
    await expect(canvas.getByText("Small")).toHaveStyle({ fontSize: "11px" });
  },
};

export const TextStyles: Story = {
  render: () => (
    <Box padding="3u">
      <Row spacing="1.5u" wrap="wrap" alignY="center">
        <Badge variant="outline">Medium</Badge>
        <Badge variant="outline" weight="regular">
          Regular
        </Badge>
        <Badge intent="success" appearance="muted" capitalization="capitalize">
          completed
        </Badge>
        <Badge variant="outline" capitalization="uppercase">
          fr-ca
        </Badge>
        <Badge variant="secondary" size="sm" numeric="tabular">
          128
        </Badge>
      </Row>
    </Box>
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
    <div className="w-80 p-6">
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
    <Box padding="3u">
      <Badge variant="secondary">
        release/*
        <Button variant="ghost" size="icon-xs" shape="pill" aria-label="Remove release/*">
          <XIcon />
        </Button>
      </Badge>
    </Box>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("release/*")).toHaveStyle({ paddingInlineEnd: "4px" });
  },
};
