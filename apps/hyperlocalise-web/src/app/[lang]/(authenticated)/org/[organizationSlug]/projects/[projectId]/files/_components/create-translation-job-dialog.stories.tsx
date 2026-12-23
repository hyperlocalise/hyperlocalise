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
import { expect, fn, userEvent, within } from "storybook/test";

import { CreateTranslationJobDialog } from "./create-translation-job-dialog";
import { createProjectFileRecord } from "./project-files.fixture";

const manyTargetLocales = [
  "da-DK",
  "de-DE",
  "fil-PH",
  "fr-FR",
  "ja-JP",
  "ko-KR",
  "nl-NL",
  "th-TH",
  "vi-VN",
  "zh-CN",
];

const meta = {
  title: "App/Project/Files/Translate With Agent Dialog",
  component: CreateTranslationJobDialog,
  parameters: {
    layout: "centered",
  },
  args: {
    open: true,
    onOpenChange: fn(),
    organizationSlug: "acme",
    projectId: "project_website",
    file: createProjectFileRecord({
      sourcePath: "_posts/en/hyperlocalise-featured-in-startmate-launchpad-club.md",
    }),
    sourceLocale: "en-US",
    targetLocales: manyTargetLocales,
    onCreated: fn(),
  },
} satisfies Meta<typeof CreateTranslationJobDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ManyLocales: Story = {
  play: async ({ canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole("dialog", { name: "Translate with agent" });

    await expect(dialog).toBeInTheDocument();
    await expect(await body.findByText("en-US")).toBeInTheDocument();
    await expect(await body.findByRole("combobox", { name: "Target locales" })).toBeInTheDocument();
    await expect(body.queryByRole("checkbox", { name: "da-DK" })).not.toBeInTheDocument();
    await expect(
      await body.findByRole("checkbox", { name: /Force translate untranslated strings/i }),
    ).not.toBeChecked();

    await userEvent.click(await body.findByRole("button", { name: "Clear" }));
    await expect(await body.findByRole("button", { name: "Translate with agent" })).toBeDisabled();

    const localeSearch = await body.findByPlaceholderText("Search locales…");
    await userEvent.click(localeSearch);
    await userEvent.type(localeSearch, "japan");
    await userEvent.click(await body.findByRole("option", { name: /Japanese \(Japan\)/i }));
    await expect(await body.findByRole("button", { name: "Remove ja-JP" })).toBeInTheDocument();
    await expect(await body.findByRole("button", { name: "Select all" })).toBeInTheDocument();
  },
};
