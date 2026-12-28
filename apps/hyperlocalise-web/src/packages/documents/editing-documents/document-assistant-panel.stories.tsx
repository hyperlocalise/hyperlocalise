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
import { expect, fn, userEvent } from "storybook/test";

import { Box } from "@/components/ui/layout/box";

import { DocumentEditorAssistantPanel } from "./document-assistant-panel";
import type { DocumentAssistantServices } from "./document-assistant.types";

const services: DocumentAssistantServices = {
  sourceLocale: "en",
  targetLocale: "de",
  lookupConcordance: async () => ({
    glossaryTerms: [
      { id: "1", source: "role", target: "Rolle", approved: true, forbidden: false },
      { id: "2", source: "team", target: "Mannschaft", approved: false, forbidden: true },
    ],
    translationMemoryMatches: [
      {
        id: "1",
        sourceText: "Give each person a role.",
        targetText: "Gib jeder Person eine Rolle.",
        matchPercent: 100,
        contextLabel: "help/roles.md",
      },
      {
        id: "2",
        sourceText: "Give each project a name.",
        targetText: "Gib jedem Projekt einen Namen.",
        matchPercent: 76,
      },
    ],
  }),
  translateBlock: async () => ({ suggestion: "Gib jeder Person im Team eine Rolle." }),
};

const never = () => new Promise<never>(() => {});
const fail = () => Promise.reject(new Error("offline"));

const meta = {
  title: "Packages/Documents/Editing documents/Document Assistant Panel",
  component: DocumentEditorAssistantPanel,
  tags: ["autodocs"],
  argTypes: {
    services: { control: false },
    focus: { control: false },
    concordanceSeed: { control: false },
  },
  decorators: [
    (Story) => (
      <Box maxWidth="form" border="standard">
        <Story />
      </Box>
    ),
  ],
  args: {
    services,
    focus: {
      status: "ok",
      sourceMarkdown: "Give each person in the team a role.",
      sourceText: "Give each person in the team a role.",
      targetMarkdown: "Gib jeder Person in der Mannschaft eine Aufgabe.",
      targetText: "Gib jeder Person in der Mannschaft eine Aufgabe.",
    },
    canEdit: true,
    onReplaceBlock: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof DocumentEditorAssistantPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Matches and terms for the block, and a button that translates it. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    await expect(await canvas.findByText("Gib jeder Person eine Rolle.")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Translate block" }));
    await expect(
      await canvas.findByText("Gib jeder Person im Team eine Rolle."),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getAllByRole("button", { name: "Insert" })[0]!);
    await expect(args.onReplaceBlock).toHaveBeenCalledWith("Gib jeder Person im Team eine Rolle.");
  },
};

/** Before someone picks a block. */
export const NothingSelected: Story = { args: { focus: { status: "none" } } };

/** The block has no match in the source document. */
export const NoSource: Story = { args: { focus: { status: "no-source" } } };

/** While it looks for matches. */
export const Loading: Story = { args: { services: { ...services, lookupConcordance: never } } };

/** When the search or the translation fails, people can try again. */
export const Failed: Story = {
  args: { services: { ...services, lookupConcordance: fail, translateBlock: fail } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Translate block" }));
    await expect(await canvas.findByRole("button", { name: "Regenerate" })).toBeInTheDocument();
  },
};

/** Trying again wouldn't help, so there is no button for it. */
export const OutOfCredits: Story = {
  args: {
    services: {
      ...services,
      translateBlock: fail,
      getErrorMessage: () => "You have no AI credits left.",
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Translate block" }));
    await expect(await canvas.findByText("You have no AI credits left.")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Regenerate" })).not.toBeInTheDocument();
  },
};

/** `canEdit={false}` leaves the matches and takes away the buttons that change text. */
export const ReadOnly: Story = {
  args: { canEdit: false },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Gib jeder Person eine Rolle.")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Insert" })).not.toBeInTheDocument();
  },
};
