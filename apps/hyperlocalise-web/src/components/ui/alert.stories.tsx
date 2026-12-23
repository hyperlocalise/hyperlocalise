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

import { Button } from "./button";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "./alert";

import { SEMANTIC_INTENTS } from "./semantic-intent";

const meta = {
  title: "UI/Alert",
  component: Alert,
} satisfies Meta<typeof Alert>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex max-w-3xl flex-col gap-4 p-6">
      <Alert>
        <InfoIcon />
        <AlertTitle>Provider sync is running</AlertTitle>
        <AlertDescription>
          New source strings will appear after the current sync completes.
        </AlertDescription>
      </Alert>
      <Alert variant="destructive">
        <WarningIcon />
        <AlertTitle>Write-back failed</AlertTitle>
        <AlertDescription>
          Resolve the provider connection before retrying this job.
        </AlertDescription>
      </Alert>
      <Alert>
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
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Provider sync is running")).toBeInTheDocument();
  },
};

export const LightIntentMatrix: Story = {
  globals: { theme: "light" },
  render: () => (
    <div className="grid max-w-5xl gap-6 bg-background p-6 text-foreground md:grid-cols-2">
      {(["muted", "solid"] as const).map((appearance) => (
        <section key={appearance} className="flex flex-col gap-3">
          <h2 className="text-sm font-medium">{appearance}</h2>
          {SEMANTIC_INTENTS.map((intent) => (
            <Alert key={intent} intent={intent} appearance={appearance} announce="static">
              <InfoIcon />
              <AlertTitle>{intent}</AlertTitle>
              <AlertDescription>
                Notice details use the matching text color. <a href="#details">View details</a>.
              </AlertDescription>
            </Alert>
          ))}
        </section>
      ))}
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("alert")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("status")).not.toBeInTheDocument();
    for (const intent of SEMANTIC_INTENTS) {
      await expect(canvas.getAllByText(intent)).toHaveLength(2);
    }
  },
};

export const DarkIntentMatrix: Story = {
  ...LightIntentMatrix,
  globals: { theme: "dark" },
};

function AnnouncementBehaviorDemo() {
  const [progress, setProgress] = useState(40);

  return (
    <div className="flex max-w-3xl flex-col gap-4 p-6">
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
        <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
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
    </div>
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
