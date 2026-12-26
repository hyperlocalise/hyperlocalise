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
import { expect, fn, screen, waitFor } from "storybook/test";

import { fieldsUsedOn } from "@/packages/custom-fields/defining-fields/custom-field";
import { customFieldsFixture } from "@/packages/custom-fields/defining-fields/custom-fields.fixture";

import { ProjectDialog } from "./project-dialog";
import { createEmptyProjectForm, type ProjectTemplateChoice } from "./project-form";

const template = {
  id: "template-app",
  name: "Two-step review with legal sign-off",
  sourceLocale: "en-US",
  targetLocales: ["fr-CA", "de-CH", "nb-NO", "ja-JP"],
  projectDescription: "Product and legal text for the app.",
  translationContext: "",
} as ProjectTemplateChoice;

const meta = {
  title: "Packages/Projects/Editing projects/Project dialog",
  component: ProjectDialog,
  args: {
    open: true,
    mode: "create",
    title: "Create project",
    description: "Add a project to track localization work and shared translation guidance.",
    initialValues: createEmptyProjectForm(),
    templates: [template],
    isSaving: false,
    onOpenChange: fn(),
    onSubmit: fn(),
  },
} satisfies Meta<typeof ProjectDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Create: Story = {};

/** The template fills in its languages and description, and keeps the name that was typed. */
export const FromTemplate: Story = {
  play: async ({ userEvent }) => {
    const name = await screen.findByRole("textbox", { name: "Name" });
    await userEvent.type(name, "Marketing site launch");
    await userEvent.click(screen.getByRole("button", { name: /^Start from:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Two-step review/ }));
    await expect(name).toHaveValue("Marketing site launch");
    await expect(screen.getByRole("textbox", { name: "Description" })).toHaveValue(
      "Product and legal text for the app.",
    );
  },
};

export const Edit: Story = {
  args: {
    mode: "edit",
    title: "Edit project",
    description: "Update the name, description and languages of this project.",
    templates: [],
    initialValues: {
      ...createEmptyProjectForm(),
      name: "Seasonal campaign landing pages, emails and in-app messages for DACH, Nordics and Benelux",
      description: "Address the reader formally. Keep campaign names in English.",
      sourceLocale: "pt-BR",
      targetLocales: ["fr-CA", "de-CH", "nb-NO", "ja-JP", "zh-TW", "sr-Latn-BA"],
      dueAt: "2027-12-31T12:00:00.000Z",
    },
  },
};

export const Copy: Story = {
  args: {
    title: "Copy project",
    canCopyAccess: true,
    initialValues: {
      ...createEmptyProjectForm(),
      name: "Marketing site (copy)",
      copyFromProjectId: "project-marketing",
      copyAccess: true,
    },
  },
};

export const MissingFields: Story = {
  args: { initialValues: { ...createEmptyProjectForm(), targetLocales: [] } },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Create project" }));
    await screen.findByText("Select at least one valid target language.");
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
};

/** The project is not made while a required field is empty. */
export const WithFields: Story = {
  args: {
    initialValues: {
      ...createEmptyProjectForm(),
      name: "Marketing site launch",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    },
    fields: fieldsUsedOn(customFieldsFixture, "project"),
  },
  play: async ({ args, userEvent }) => {
    const create = await screen.findByRole("button", { name: "Create project" });
    await userEvent.click(create);
    await waitFor(() => expect(screen.getByText("Choose one.")).toBeVisible());
    await expect(args.onSubmit).not.toHaveBeenCalled();
    const picker = screen.getByRole("button", { name: /^Client/ });
    await expect(picker).toHaveFocus();
    await userEvent.click(picker);
    await userEvent.click(await screen.findByRole("option", { name: "Northwind" }));
    await userEvent.click(create);
    const [client] = customFieldsFixture;
    await expect(args.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ customFields: { [client!.id]: client!.options[0]!.id } }),
    );
  },
};
