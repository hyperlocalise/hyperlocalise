"use client";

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
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";

import { ContentEditorLocaleSelect } from "./language-picker";
import { ALL_CONTENT_EDITOR_REPOSITORIES } from "./repositories";
import { ContentEditorRepositorySelect, RepositoryMenu } from "./repository-picker";

const repositories = [
  ALL_CONTENT_EDITOR_REPOSITORIES,
  "github:northwind-industries-holdings/customer-facing-billing-and-payments-web",
  "gitlab:acme/docs",
];

const meta = {
  title: "Packages/Content editor/Opening files/Pickers",
  component: ContentEditorLocaleSelect,
  args: {
    targetLocales: ["fr-FR", "ja-JP", "ar-SA", "zh-Hant-TW"],
    selectedTargetLocale: "fr-FR",
    onTargetLocaleChange: fn(),
  },
} satisfies Meta<typeof ContentEditorLocaleSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Language: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "Target language" }));
    const option = await screen.findByRole("option", { name: /Japanese/ });
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await expect(args.onTargetLocaleChange).toHaveBeenCalledWith("ja-JP");
  },
};

function RepositoryPickers() {
  const [value, setValue] = useState(repositories[1]!);
  return (
    <Rows spacing="2u">
      <ContentEditorRepositorySelect
        repositoryFullNames={repositories}
        selectedRepositoryFullName={value}
        onRepositoryChange={setValue}
      />
      <RepositoryMenu repositoryFullNames={repositories} value={value} onValueChange={setValue} />
    </Rows>
  );
}

/** As a select above the list of files, and as a menu in the dialog. */
export const Repository: Story = { render: () => <RepositoryPickers /> };
