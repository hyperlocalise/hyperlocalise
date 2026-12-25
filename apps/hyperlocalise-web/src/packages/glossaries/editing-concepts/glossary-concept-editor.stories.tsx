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

import type { EditedTerm } from "./edited-concept";
import { GlossaryConceptEditor } from "./glossary-concept-editor";
import { GlossaryConceptStore } from "./glossary-concept-store";

function term(id: string, overrides: Partial<EditedTerm>): EditedTerm {
  return {
    id,
    locale: "en-US",
    term: "Agency",
    partOfSpeech: "noun",
    gender: null,
    termType: "full_form",
    status: "preferred",
    description: "",
    note: "",
    url: null,
    caseSensitive: false,
    forbidden: false,
    createdAt: "2026-08-18T09:00:00.000Z",
    updatedAt: "2026-08-19T12:00:00.000Z",
    ...overrides,
  };
}

function savedConcept() {
  const store = new GlossaryConceptStore({ creating: false });
  store.setSourceLocale("en-US");
  store.hydrateFromServer({
    id: "concept-1",
    primaryTerm: "Agency",
    subject: "Accounts",
    definition: "A person or company that acts for another.",
    translatable: true,
    note: "",
    url: null,
    terms: [
      term("term-1", {}),
      term("term-2", { locale: "fr-FR", term: "Agence", gender: "feminine", status: "draft" }),
    ],
  });
  return store;
}

function newConcept() {
  const store = new GlossaryConceptStore({ creating: true });
  store.initializeNewConcept("en-US");
  return store;
}

const meta = {
  title: "Packages/Glossaries/Editing concepts/Editor",
  component: GlossaryConceptEditor,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: {
    store: savedConcept(),
    conceptName: "Agency",
    sourceLocale: "en-US",
    locales: ["en-US", "fr-FR", "de-DE"],
    matchingDefaults: { caseSensitive: false, includeWordForms: true },
    canContribute: true,
    historyLink: <a href="/org/acme/glossaries/glossary-1/concepts/concept-1/history" />,
    termsPage: { returned: 2, total: 2, hasMore: false, nextCursor: null, loading: false },
    onCancel: fn(),
    onSave: fn(async () => {}),
    onDelete: fn(async () => {}),
  },
} satisfies Meta<typeof GlossaryConceptEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Each story starts again, because a store keeps what is typed. */
export const Default: Story = {
  render: (args) => <GlossaryConceptEditor {...args} store={savedConcept()} />,
  play: async ({ args, canvas, userEvent }) => {
    const [, term] = canvas.getAllByDisplayValue("Agency");
    await userEvent.type(term!, " team");
    await expect(canvas.getByRole("textbox", { name: "Primary term" })).toHaveValue("Agency team");
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(args.onSave).toHaveBeenCalledOnce());
    await userEvent.click(canvas.getAllByRole("button", { name: "Expand term details" })[0]!);
    await expect(canvas.getByText(/ID term-1/)).toBeVisible();
  },
};

export const NotSaved: Story = {
  args: {
    onSave: fn(async () => {
      throw new Error("Only the Product team can change this glossary.");
    }),
  },
  render: (args) => <GlossaryConceptEditor {...args} store={savedConcept()} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Subject" }), " law");
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(/Only the Product team/);
  },
};

export const NewConcept: Story = {
  args: { conceptName: "Add term", historyLink: undefined, termsPage: undefined },
  render: (args) => <GlossaryConceptEditor {...args} store={newConcept()} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "Add term" })[0]!);
    await userEvent.click(await screen.findByRole("button", { name: /French/ }));
    await waitFor(() => expect(canvas.getAllByPlaceholderText("Term")).toHaveLength(2));
  },
};

export const ReadOnly: Story = { args: { canContribute: false } };
