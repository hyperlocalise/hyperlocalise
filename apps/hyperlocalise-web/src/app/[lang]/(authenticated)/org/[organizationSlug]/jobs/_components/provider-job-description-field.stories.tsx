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
import { expect, userEvent } from "storybook/test";

import { organizationImagesMswHandlers } from "@/lib/files/organization-images-msw-handlers";

import { longJobContext } from "./long-job-context.fixture";
import { ProviderJobDescriptionFieldView } from "./provider-job-description-field";

const description = [
  "Translate the product launch page for the spring campaign.",
  "",
  "- Keep product names in English",
  "- Use a friendly, concise tone",
].join("\n");

const descriptionWithImage = [
  "Translate the product launch page for the spring campaign.",
  "",
  "![Launch banner](https://placehold.co/640x360/png?text=Launch+banner)",
  "",
  "- Keep product names in English",
  "- Use a friendly, concise tone",
].join("\n");

const meta = {
  title: "App/Jobs/Provider Job Description Field",
  component: ProviderJobDescriptionFieldView,
  render: (args) => (
    <div className="max-w-2xl p-6">
      <ProviderJobDescriptionFieldView {...args} />
    </div>
  ),
} satisfies Meta<typeof ProviderJobDescriptionFieldView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ReadOnlyEmpty: Story = {
  args: {
    description: "",
    editable: false,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No description")).toBeInTheDocument();
  },
};

export const ReadOnlyMarkdown: Story = {
  args: {
    description,
    editable: false,
  },
};

export const ReadOnlyWithImage: Story = {
  args: {
    description: descriptionWithImage,
    editable: false,
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("img", { name: "Launch banner" })).toBeInTheDocument();
  },
};

export const EditablePreview: Story = {
  args: {
    description,
    editable: true,
    onSaveDescription: async (nextDescription) => nextDescription,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Edit description" })).toBeInTheDocument();
  },
};

export const EditingWithImageUpload: Story = {
  args: {
    description: descriptionWithImage,
    editable: true,
    initialIsEditing: true,
    imageUpload: { organizationSlug: "acme" },
    onSaveDescription: async (nextDescription) => nextDescription,
  },
  parameters: {
    msw: {
      handlers: organizationImagesMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Insert image" })).toBeInTheDocument();
    await expect(await canvas.findByRole("img", { name: "Launch banner" })).toBeInTheDocument();
  },
};

export const EditingDirty: Story = {
  args: {
    description,
    editable: true,
    initialIsEditing: true,
    initialDraft: `${description}\n\nPlease preserve placeholders like {userName}.`,
    onSaveDescription: async (nextDescription) => nextDescription,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Save description" })).toBeEnabled();
  },
};

export const Saving: Story = {
  args: {
    description,
    editable: true,
    initialIsEditing: true,
    initialDraft: `${description}\n\nSaving this revised brief.`,
    isSaving: true,
    onSaveDescription: async (nextDescription) => nextDescription,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Saving…" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  },
};

export const SaveError: Story = {
  args: {
    description,
    editable: true,
    initialIsEditing: true,
    initialDraft: `${description}\n\nThis save will fail.`,
    onSaveDescription: async () => {
      throw new Error("Crowdin rejected the update.");
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save description" }));
    await expect(canvas.getByRole("button", { name: "Save description" })).toBeEnabled();
  },
};

/** Twelve lines of a long brief show, so the job's properties below stay close. */
export const LongText: Story = {
  args: {
    description: longJobContext,
    editable: true,
    maxLength: 20_000,
    onSaveDescription: async (nextDescription) => nextDescription,
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Show more" }));
    await expect(canvas.getByRole("button", { name: "Show less" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Show less" }));
  },
};

/** Over the limit, saving is off and the reason shows above the buttons. */
export const TooLong: Story = {
  args: {
    description,
    initialDraft: longJobContext.repeat(2),
    initialIsEditing: true,
    editable: true,
    maxLength: 2_048,
    onSaveDescription: async (nextDescription) => nextDescription,
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent("2,048 characters");
    await expect(canvas.getByRole("button", { name: "Save description" })).toBeDisabled();
  },
};
