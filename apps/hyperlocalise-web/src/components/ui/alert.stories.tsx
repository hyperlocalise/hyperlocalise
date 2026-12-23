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
import { useState } from "react";
import { WarningIcon, InfoIcon } from "@phosphor-icons/react/ssr";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "./alert";
import { Button } from "./button";
import { Grid } from "./layout/grid";
import { Rows } from "./layout/rows";
import { SEMANTIC_INTENTS } from "./semantic-intent";
import { Text } from "./typography";

const meta = {
  title: "UI/Alert",
  component: Alert,
  tags: ["autodocs"],
  args: { intent: "info", appearance: "muted", announce: "static" },
  argTypes: {
    intent: { control: "select", options: SEMANTIC_INTENTS },
    appearance: { control: "inline-radio", options: ["muted", "solid"] },
    announce: { control: "inline-radio", options: ["static", "polite", "urgent"] },
    // Replaced by `intent` and `announce`.
    variant: { control: false },
    role: { control: false },
    children: { control: false },
  },
} satisfies Meta<typeof Alert>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A notice about the current view. Always pass `intent` for its look and `announce` for its voice. */
export const Default: Story = {
  render: (args) => (
    <Alert {...args}>
      <InfoIcon />
      <AlertTitle>Provider sync is running</AlertTitle>
      <AlertDescription>
        New source strings will appear after the current sync completes.
      </AlertDescription>
    </Alert>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Provider sync is running")).toBeInTheDocument();
    await expect(canvas.queryByRole("status")).not.toBeInTheDocument();
  },
};

/** One action that solves the problem or leads to it. It sits at the end of the notice. */
export const WithAction: Story = {
  args: { intent: "success" },
  render: (args) => (
    <Alert {...args}>
      <InfoIcon />
      <AlertTitle>GitHub repository connected</AlertTitle>
      <AlertDescription>
        Automation can open translation pull requests for this project.
      </AlertDescription>
      <AlertAction>
        <Button size="sm" variant="outline">
          Configure
        </Button>
      </AlertAction>
    </Alert>
  ),
};

/** `intent` is what the notice means. `muted` fits most pages, and `solid` is for what can't wait. */
export const Intents: Story = {
  render: () => (
    <Grid columns={{ base: 1, medium: 2 }} spacing="3u">
      {(["muted", "solid"] as const).map((appearance) => (
        <Rows key={appearance} spacing="1.5u">
          <Text weight="medium">{appearance}</Text>
          {SEMANTIC_INTENTS.map((intent) => (
            <Alert key={intent} intent={intent} appearance={appearance} announce="static">
              <InfoIcon />
              <AlertTitle>{intent}</AlertTitle>
              <AlertDescription>
                Notice details use the matching text color. <a href="#details">View details</a>.
              </AlertDescription>
            </Alert>
          ))}
        </Rows>
      ))}
    </Grid>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("status")).not.toBeInTheDocument();
    for (const intent of SEMANTIC_INTENTS) {
      await expect(canvas.getAllByText(intent)).toHaveLength(2);
    }
  },
};

/** The older `variant` prop, still used in some places. Use `intent` for new notices. */
export const OlderVariant: Story = {
  args: { intent: undefined, appearance: undefined, variant: "destructive" },
  render: (args) => (
    <Alert {...args}>
      <WarningIcon />
      <AlertTitle>Write-back failed</AlertTitle>
      <AlertDescription>Resolve the provider connection before retrying this job.</AlertDescription>
    </Alert>
  ),
};

function AnnouncementBehaviorDemo() {
  const [progress, setProgress] = useState(40);

  return (
    <Rows spacing="2u">
      <Alert announce="static" intent="info">
        <InfoIcon />
        <AlertTitle>Static guidance</AlertTitle>
        <AlertDescription>
          Read in document order. Use for banners that explain the current view.
        </AlertDescription>
      </Alert>
      <Alert announce="polite" intent="warning">
        <InfoIcon />
        <AlertTitle>Polite update</AlertTitle>
        <AlertDescription layout="row">
          <span>Scan {progress}% complete.</span>
          <Button size="sm" variant="outline" onClick={() => setProgress((value) => value + 10)}>
            Advance scan
          </Button>
        </AlertDescription>
      </Alert>
      <Alert announce="urgent" intent="destructive">
        <WarningIcon />
        <AlertTitle>Urgent announcement</AlertTitle>
        <AlertDescription>Write-back failed. Retry before the provider sync runs.</AlertDescription>
      </Alert>
    </Rows>
  );
}

/**
 * `announce` sets how screen readers hear an Alert; `intent` only sets how it looks.
 * The polite Alert stays mounted while its text changes, so each update is announced.
 */
export const AnnouncementBehavior: Story = {
  render: () => <AnnouncementBehaviorDemo />,
  play: async ({ canvas, userEvent }) => {
    const status = canvas.getByRole("status");
    await expect(status).toHaveTextContent("Scan 40% complete.");
    await expect(canvas.getByRole("alert")).toHaveTextContent("Urgent announcement");
    await expect(
      canvas.getByText("Static guidance").closest("[data-slot=alert]"),
    ).not.toHaveAttribute("role");
    await userEvent.click(canvas.getByRole("button", { name: "Advance scan" }));
    await expect(canvas.getByRole("status")).toBe(status);
    await expect(status).toHaveTextContent("Scan 50% complete.");
  },
};

/** `compact` fits one or two lines inside a panel, dialog or editor. */
export const Compact: Story = {
  render: () => (
    <div className="flex w-full max-w-md flex-col gap-3">
      <Alert announce="static" intent="warning" size="compact">
        <WarningIcon />
        <AlertDescription>Only approved translations are pushed.</AlertDescription>
      </Alert>
      <Alert announce="static" intent="info" size="compact">
        <InfoIcon />
        <AlertDescription>
          This file has no translation yet, so it shows the source text until someone starts.
        </AlertDescription>
      </Alert>
    </div>
  ),
};

/** `spacing` stacks what is inside the description, and `layout="row"` puts a button at its end. */
export const DescriptionLayouts: Story = {
  render: () => (
    <Rows spacing="2u">
      <Alert announce="static" intent="destructive">
        <WarningIcon />
        <AlertTitle>This panel could not load</AlertTitle>
        <AlertDescription spacing="1.5u">
          <p>Your work is saved. Try to load the panel again.</p>
          <Button size="sm" variant="outline">
            Try again
          </Button>
        </AlertDescription>
      </Alert>
      <Alert announce="static">
        <AlertDescription layout="row">
          <span>You are looking at an older scan.</span>
          <Button size="sm" variant="outline">
            Show the latest
          </Button>
        </AlertDescription>
      </Alert>
    </Rows>
  ),
  play: async ({ canvas }) => {
    const retry = canvas.getByRole("button", { name: "Try again" });
    await expect(retry.offsetWidth).toBeLessThan(retry.parentElement!.offsetWidth / 2);
  },
};

export const Banner: Story = {
  render: () => (
    <div className="flex h-48 max-w-lg flex-col overflow-hidden rounded-lg border border-border">
      <Alert announce="static" intent="warning" placement="banner">
        <AlertDescription>This file changed after you opened it.</AlertDescription>
      </Alert>
      <p className="p-4 text-sm">The content of the panel.</p>
    </div>
  ),
};
