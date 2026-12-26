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
import { expect, fn, waitFor } from "storybook/test";

import { GlossarySettingsPanel } from "./glossary-settings-panel";

const meta = {
  title: "Packages/Glossaries/Editing glossaries/Settings",
  component: GlossarySettingsPanel,
  parameters: { layout: "padded" },
  args: {
    glossaryId: "glossary-1",
    sourceLocale: "en-US",
    locales: ["en-US", "fr-FR", "de-DE"],
    settings: {
      defaultIncludeWordForms: true,
      defaultCaseSensitive: false,
      requiredLocales: ["fr-FR"],
      allowProposals: true,
    },
    canManage: true,
    missingRequiredLocaleCount: 38,
    projects: [
      {
        projectId: "project-1",
        projectName: "Marketing site",
        targetLocales: ["fr-FR", "es-ES"],
        glossaries: [
          { glossaryId: "glossary-2", name: "Brand terms" },
          { glossaryId: "glossary-1", name: "Product terminology" },
        ],
      },
    ],
    onSave: fn(async () => {}),
    onManageProjects: fn(),
  },
} satisfies Meta<typeof GlossarySettingsPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Remove French (France)" }));
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith({ requiredLocales: [] }));
  },
};

/** The switch goes back, and the notice says so under that setting. */
export const NotSaved: Story = {
  args: {
    onSave: fn(async () => {
      throw new Error("Only the Product team can change this glossary.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    const caseSensitive = canvas.getByRole("switch", { name: "Case-sensitive" });
    await userEvent.click(caseSensitive);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't save the settings");
    await waitFor(() => expect(caseSensitive).not.toBeChecked());
  },
};

export const ReadOnly: Story = {
  args: { canManage: false, missingRequiredLocaleCount: 0, projects: [] },
};
