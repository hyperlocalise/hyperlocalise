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

import { FailureNotice } from "@/components/ui/failure-notice";

import { ProjectTemplateDialog } from "./project-template-dialog";
import { createEmptyProjectTemplateForm } from "./project-template-form";

const meta = {
  title: "Packages/Projects/Setting up project templates/Template dialog",
  component: ProjectTemplateDialog,
  args: {
    open: true,
    mode: "edit",
    initialValues: {
      ...createEmptyProjectTemplateForm(),
      name: "App UI strings",
      targetLocales: ["fr-FR", "de-DE"],
      memoryIds: ["tm_working", "tm_master"],
      memoryRoles: {
        tm_working: { role: "working", autoPromote: true },
        tm_master: { role: "master", autoPromote: true },
      },
    },
    teams: [{ id: "team_1", name: "Localization" }],
    memories: [
      { id: "tm_working", name: "Checkout working TM", canWrite: true },
      { id: "tm_master", name: "Brand master TM", canWrite: true },
      { id: "tm_crowdin", name: "Crowdin product TM", canWrite: false },
    ],
    glossaries: [],
    isSaving: false,
    onOpenChange: fn(),
    onSubmit: fn(),
  },
} satisfies Meta<typeof ProjectTemplateDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MemoryRoles: Story = {
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    await expect(
      dialog.getByRole("checkbox", { name: "Promote when a task chain finishes" }),
    ).toBeChecked();
    await userEvent.click(dialog.getByRole("button", { name: /^Translation memories:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Crowdin product TM/ }));
    await userEvent.keyboard("{Escape}");
    // It comes from another tool, so nothing can be written to it.
    await userEvent.click(dialog.getByRole("combobox", { name: "Role of Crowdin product TM" }));
    await expect(await screen.findByRole("option", { name: /^Reference/ })).toBeVisible();
    await expect(screen.queryByRole("option", { name: /^Master/ })).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(dialog.getByRole("button", { name: "Save template" }));
    await expect(args.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        memoryIds: ["tm_working", "tm_master", "tm_crowdin"],
        memoryRoles: expect.objectContaining({
          tm_master: { role: "master", autoPromote: true },
          tm_crowdin: { role: "reference", autoPromote: true },
        }),
      }),
    );
  },
};

export const Create: Story = {
  args: { mode: "create", initialValues: createEmptyProjectTemplateForm() },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Save template" }));
    await expect(await dialog.findByText("Enter a template name.")).toBeInTheDocument();
    await expect(dialog.getByText("Check Target languages.")).toBeInTheDocument();
    await userEvent.type(dialog.getByRole("textbox", { name: "Name" }), "App UI strings");
    await userEvent.click(dialog.getByRole("button", { name: /^Target languages:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /fr-FR/ }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() =>
      expect(dialog.queryByText("Check Target languages.")).not.toBeInTheDocument(),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Save template" }));
    await expect(args.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ name: "App UI strings", targetLocales: ["fr-FR"] }),
    );
  },
};

export const LongTexts: Story = {
  args: {
    initialValues: {
      ...createEmptyProjectTemplateForm(),
      name: "Two-step review with legal sign-off, medical content (do not edit without asking Regulatory)",
      description:
        "For the regulatory team in Munich. Every string gets two reviews by different people.",
      sourceLocale: "zh-Hant-HK",
      targetLocales: ["fr-CA", "de-CH", "nb-NO", "sr-Latn-BA", "ar-EG", "es-419", "pt-BR", "ja-JP"],
      teamId: "team_long",
      memoryIds: ["tm_long", "tm_master", "tm_gone"],
      memoryRoles: {
        tm_long: { role: "working", autoPromote: true },
        tm_master: { role: "master", autoPromote: false },
      },
      glossaryIds: ["gl_long", "gl_x"],
      defaultJobTemplateId: "jt_gone",
      projectDescription: "Instructions for use of medical devices.",
      translationContext:
        "Address the reader formally.\nKeep campaign names in English.\nNever shorten a warning, also when it doesn't fit.",
      sourceReviewRequired: true,
      deliveryRequirement: "two_reviews",
      placeholderPatterns: "%\\w+%\n\\{\\{[a-zA-Z_][a-zA-Z0-9_.]*(\\|[a-z]+)?\\}\\}",
    },
    teams: [
      {
        id: "team_long",
        name: "Globalisation, Regulatory Affairs and Customer Communications EMEA",
      },
    ],
    memories: [
      {
        id: "tm_long",
        name: "Approved regulatory and medical device translations, import from Trados 2024",
        canWrite: true,
      },
      { id: "tm_master", name: "Brand master TM", canWrite: true },
    ],
    glossaries: [
      {
        id: "gl_long",
        name: "Approved regulatory and medical device terminology for all European markets",
        sourceLocale: "zh-Hant-HK",
      },
      { id: "gl_x", name: "X", sourceLocale: "zh-Hant-HK" },
    ],
  },
};

export const NotSaved: Story = {
  args: { failure: <FailureNotice title="Couldn't save the template" /> },
};
