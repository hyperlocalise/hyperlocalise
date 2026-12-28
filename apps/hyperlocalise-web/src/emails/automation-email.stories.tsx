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
import { render } from "@react-email/render";
import { expect } from "storybook/test";

import { AutomationEmail, type AutomationEmailProps } from "./automation-email";
import { emailCanvas, EmailStory } from "./parts/email-story";

const meta = {
  title: "Emails/Automation",
  parameters: { layout: "fullscreen", themes: { themeOverride: "light" } },
  args: {
    summary: {
      outcome: "failed",
      name: "Translate new release notes",
      why: "The job it made can't be found any more.",
      next: null,
      sourceFilename: "release-notes.md",
      locales: ["de-DE", "es-ES", "fr-FR", "ja-JP"],
      projectName: "Release notes",
    },
    message: null,
    workspaceName: "Acme",
    automationUrl: "https://app.hyperlocalise.com/org/acme/automations/automation_1",
    imagesUrl: "/images/email",
  } satisfies AutomationEmailProps,
  loaders: [
    async ({ args }) => ({
      html: await render(<AutomationEmail {...(args as AutomationEmailProps)} />),
    }),
  ],
  render: (_args, { loaded }) => <EmailStory html={String(loaded.html)} />,
} satisfies Meta<AutomationEmailProps>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Failed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await emailCanvas(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "Translate new release notes" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Automation failed")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Open the automation" })).toBeInTheDocument();
  },
};

/** The agent wrote the message itself, in Markdown. */
export const OwnMessage: Story = {
  args: {
    summary: {
      outcome: "completed",
      name: "Weekly review of the German texts",
      why: null,
      next: null,
      sourceFilename: null,
      locales: [],
      projectName: "Online shop",
    },
    message:
      "## Two things to fix\n\n- **checkout.pay_now** is longer than its button.\n- **cart.empty** says “Warenkorb” and “Einkaufswagen”. See the [glossary](https://example.com/glossary).\n\nThe other 212 strings read well.",
  },
  play: async ({ canvasElement }) => {
    const canvas = await emailCanvas(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "Two things to fix" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByRole("link", { name: "https://example.com/glossary" }),
    ).toBeInTheDocument();
  },
};
