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

import { emailCanvas, EmailStory } from "./parts/email-story";
import {
  TranslatedFileEmail,
  UntranslatedFileEmail,
  type TranslatedFileEmailProps,
} from "./translated-file-email";

const meta = {
  title: "Emails/Translated file",
  parameters: { layout: "fullscreen", themes: { themeOverride: "light" } },
  args: {
    imagesUrl: "/images/email",
    filename: "pricing-page.docx",
    outputFilename: "pricing-page-de-DE.docx",
    sourceLocale: "en-GB",
    targetLocale: "de-DE",
    instructions: "Use the informal “du”",
    requestId: "7f3a91c2",
  } satisfies TranslatedFileEmailProps,
  loaders: [
    async ({ args }) => ({
      html: await render(<TranslatedFileEmail {...(args as TranslatedFileEmailProps)} />),
    }),
  ],
  render: (_args, { loaded }) => <EmailStory html={String(loaded.html)} />,
} satisfies Meta<TranslatedFileEmailProps>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Ready: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await emailCanvas(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: "pricing-page.docx" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("pricing-page-de-DE.docx")).toBeInTheDocument();
  },
};

export const Failed: Story = {
  loaders: [
    async ({ args }) => ({
      failed: await render(
        <UntranslatedFileEmail
          {...(args as TranslatedFileEmailProps)}
          reason="the attachment couldn't be retrieved from the email. It may have been too large or the link expired."
        />,
      ),
    }),
  ],
  render: (_args, { loaded }) => <EmailStory html={String(loaded.failed)} />,
  play: async ({ canvasElement }) => {
    const canvas = await emailCanvas(canvasElement);
    await expect(await canvas.findByText("Couldn't translate")).toBeInTheDocument();
    await expect(canvas.getByText(/^The attachment couldn't be retrieved/)).toBeInTheDocument();
  },
};
