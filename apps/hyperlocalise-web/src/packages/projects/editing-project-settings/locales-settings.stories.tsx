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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import type { ProjectLocales } from "@/packages/projects/editing-projects/project-form";

import { LocalesSettings } from "./locales-settings";
import { useLocalesSetting } from "./use-locales-setting";

const PROJECT = { sourceLocale: "en-US", targetLocales: ["de-DE", "ja-JP", "ar"] };

function LocalesSettingsDemo({
  saved,
  sourceLocaleLocked,
  localesEditable,
  onSave,
}: {
  saved: ProjectLocales;
  sourceLocaleLocked: boolean;
  localesEditable: boolean;
  onSave: (locales: ProjectLocales) => Promise<unknown>;
}) {
  return (
    <LocalesSettings
      project={{ ...saved, sourceLocaleLocked }}
      localesEditable={localesEditable}
      locales={useLocalesSetting({ saved, onSave })}
    />
  );
}

const meta = {
  title: "Packages/Projects/Editing project settings/Languages",
  component: LocalesSettingsDemo,
  args: {
    saved: PROJECT,
    sourceLocaleLocked: true,
    localesEditable: true,
    onSave: fn(async () => undefined),
  },
} satisfies Meta<typeof LocalesSettingsDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

async function toggleTarget(canvasElement: HTMLElement, locale: string) {
  await userEvent.click(within(canvasElement).getByRole("button", { name: /^Target languages:/ }));
  await userEvent.click(await screen.findByRole("option", { name: new RegExp(locale) }));
  await userEvent.keyboard("{Escape}");
}

/** The targets are saved once their list closes. */
export const Default: Story = {
  play: async ({ args, canvas, canvasElement }) => {
    await toggleTarget(canvasElement, "fr-FR");
    await waitFor(() => expect(canvas.getByText("Saved")).toBeVisible());
    await expect(args.onSave).toHaveBeenCalledWith({
      sourceLocale: "en-US",
      targetLocales: ["ar", "de-DE", "fr-FR", "ja-JP"],
    });
  },
};

/** A project of a connected TMS keeps its languages there. */
export const FromConnectedTms: Story = { args: { localesEditable: false } };

/** Nothing is saved until there is a language to translate into. */
export const OnlySourceChosen: Story = {
  args: { saved: { sourceLocale: "", targetLocales: [] }, sourceLocaleLocked: false },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Source language:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /en-US/ }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Choose at least one target language.",
    );
    await expect(args.onSave).not.toHaveBeenCalled();
  },
};

export const AsksBeforeRemoving: Story = {
  play: async ({ args, canvasElement }) => {
    await toggleTarget(canvasElement, "ja-JP");
    const dialog = within(await screen.findByRole("alertdialog"));
    await expect(args.onSave).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: /^Remove/ }));
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({
        sourceLocale: "en-US",
        targetLocales: ["ar", "de-DE"],
      }),
    );
  },
};

/** The list shows what is saved again, and Try again keeps the choice. */
export const SaveFailed: Story = {
  args: { onSave: fn(() => Promise.reject(new Error("Only project managers can change them."))) },
  play: async ({ canvas, canvasElement }) => {
    await toggleTarget(canvasElement, "fr-FR");
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Only project managers");
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  },
};
