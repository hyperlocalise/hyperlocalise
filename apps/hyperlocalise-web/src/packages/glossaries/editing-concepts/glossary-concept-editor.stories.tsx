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
import { expect, fn, screen, userEvent as createUser, waitFor } from "storybook/test";

import { conceptPictureUrl } from "@/packages/glossaries/showing-pictures/concept-picture.fixture";

import type { EditedConcept, EditedTerm } from "./edited-concept";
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

function savedConcept(overrides: Partial<EditedConcept> = {}) {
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
    ...overrides,
  });
  return store;
}

function conceptWithPicture() {
  return savedConcept({
    primaryTerm: "Bezel",
    subject: "Watches",
    definition: "The ring around the glass of a watch.",
    figure: "file_old",
    terms: [
      term("term-1", { term: "Bezel" }),
      term("term-2", { locale: "fr-FR", term: "Lunette", gender: "feminine" }),
    ],
  });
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
    termsPage: { shown: 2, total: 2 },
    pictureUrl: () => conceptPictureUrl,
    onUploadPicture: fn(async () => ({ id: "file_new" })),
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
    await userEvent.type(canvas.getByDisplayValue("Agency"), " team");
    await expect(canvas.getByRole("heading", { name: "Agency team" })).toBeVisible();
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

/** Adds a picture, which goes with the concept on Save. */
export const AddPicture: Story = {
  render: function Render(args) {
    const [store] = useState(() => savedConcept());
    return <GlossaryConceptEditor {...args} store={store} />;
  },
  play: async ({ args, canvas, canvasElement, userEvent }) => {
    const uploader = createUser.setup({ pointerEventsCheck: 0 });
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    // The input is hidden behind the area, so skip the check for a pointer.
    await uploader.upload(input, new File(["png"], "bezel.png", { type: "image/png" }));
    await expect(await canvas.findByRole("img", { name: "Agency" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(args.onSave).toHaveBeenCalledOnce());
  },
};

export const WithPicture: Story = {
  render: function Render(args) {
    const [store] = useState(conceptWithPicture);
    return <GlossaryConceptEditor {...args} store={store} />;
  },
};

export const RemovePicture: Story = {
  ...WithPicture,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));
    await expect(canvas.queryByRole("img", { name: "Bezel" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Save changes" })).toBeEnabled();
  },
};

/** The upload failed. The concept stays as it was. */
export const PictureNotAdded: Story = {
  ...AddPicture,
  args: {
    onUploadPicture: fn(async () => {
      throw new Error("File upload is too large");
    }),
  },
  play: async ({ canvas, canvasElement }) => {
    const uploader = createUser.setup({ pointerEventsCheck: 0 });
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    // The input is hidden behind the area, so skip the check for a pointer.
    await uploader.upload(input, new File(["png"], "bezel.png", { type: "image/png" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("File upload is too large");
    await expect(canvas.getByRole("button", { name: "Save changes" })).toBeDisabled();
  },
};

export const ReadOnlyWithPicture: Story = {
  ...WithPicture,
  args: { canContribute: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "Bezel" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Replace" })).not.toBeInTheDocument();
  },
};

/** An imported concept names a picture on another site, which is never loaded on its own. */
export const PictureOnAnotherSite: Story = {
  render: function Render(args) {
    const [store] = useState(() => savedConcept({ figure: "https://example.com/bezel.png" }));
    return <GlossaryConceptEditor {...args} store={store} />;
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("https://example.com/bezel.png")).toBeVisible();
    await expect(canvas.queryByRole("img", { name: "Agency" })).not.toBeInTheDocument();
  },
};

/** More terms than one page holds: the next ones join the ones that show. */
export const MoreTerms: Story = {
  args: { termsPage: { shown: 50, total: 128, onShowMore: fn() } },
  render: (args) => <GlossaryConceptEditor {...args} store={savedConcept()} />,
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show 50 more" }));
    await expect(args.termsPage!.onShowMore).toHaveBeenCalledOnce();
  },
};

export const AskBeforeDeleting: Story = {
  render: (args) => <GlossaryConceptEditor {...args} store={savedConcept()} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "More actions for Agency" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete concept" }));
    await expect(await screen.findByRole("alertdialog", { name: "Delete Agency?" })).toBeVisible();
  },
};

/** Long terms in scripts of different widths, and a long subject and definition. */
export const WorstCase: Story = {
  args: {
    termsPage: { shown: 4, total: 4 },
    conceptName: "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft",
  },
  render: function Render(args) {
    const [store] = useState(() =>
      savedConcept({
        subject: "Corporate law, agency agreements and international distribution contracts",
        definition:
          "A person or company that acts for another, in every market we sell in. ".repeat(5),
        url: "https://terminology.example.com/concepts/legal/agency?version=2026-11-30&view=full",
        terms: [
          term("term-1", {
            term: "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft",
          }),
          term("term-2", {
            locale: "ar-SA",
            term: "وكالة تجارية معتمدة لدى الشركة",
            status: "draft",
          }),
          term("term-3", { locale: "zh-Hant-TW", term: "代理商", status: "admitted" }),
          term("term-4", { locale: "zh-Hant-TW", term: "經銷代理", status: "not_recommended" }),
        ],
      }),
    );
    return <GlossaryConceptEditor {...args} store={store} />;
  },
};
