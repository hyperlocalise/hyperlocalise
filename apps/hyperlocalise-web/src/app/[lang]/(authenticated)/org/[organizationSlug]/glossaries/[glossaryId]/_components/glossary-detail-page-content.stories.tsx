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
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import type { GlossaryConceptRecord, GlossaryRecord } from "@/api/routes/glossary/glossary.schema";
import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";

import { createGlossaryDetailMswHandlers } from "./glossary-detail-page-content-msw-handlers";
import { GlossaryConceptDetail } from "./glossary-concept-detail";
import { NativeGlossaryDetail } from "./native-glossary-detail";

const fixedNow = "2026-08-19T12:00:00.000Z";
const glossaryId = "glossary-1";
const conceptId = "concept-1";

const glossaryFixture: GlossaryRecord = {
  id: glossaryId,
  organizationId: "org-1",
  createdByUserId: "user-1",
  name: "Product terminology",
  description: "Shared terminology for product and support content.",
  sourceLocale: "en-US",
  targetLocale: null,
  status: "active",
  source: "native",
  controlLevel: "org",
  teamId: null,
  externalProviderKind: null,
  externalProjectId: null,
  externalResourceType: null,
  externalGlossaryId: null,
  localeCoverage: ["en-US", "vi-VN"],
  languages: [
    { locale: "en-US", name: "American English", isSource: true },
    { locale: "vi-VN", name: "Vietnamese (Vietnam)", isSource: false },
  ],
  termCount: 2,
  syncState: null,
  termCapabilities: { preferredTerms: true, forbiddenTerms: true },
  externalUrl: null,
  lastSyncedAt: null,
  lastSyncErrorAt: null,
  lastSyncErrorMessage: null,
  createdAt: fixedNow,
  updatedAt: fixedNow,
};

const conceptFixture: GlossaryConceptRecord = {
  id: conceptId,
  glossaryId,
  primaryTerm: "Agency",
  subject: "Accounts",
  definition: "An organization or person authorized to act on behalf of another.",
  translatable: true,
  note: "Use for partner and reseller terminology.",
  url: "https://example.com/terminology/agency",
  createdAt: fixedNow,
  updatedAt: fixedNow,
  terms: [
    {
      id: "term-en-1",
      glossaryId,
      conceptId,
      locale: "en-US",
      term: "Agency",
      isPrimary: true,
      description: "",
      note: "",
      partOfSpeech: "Noun",
      gender: null,
      termType: "full form",
      status: "preferred",
      caseSensitive: false,
      forbidden: false,
      provenance: "native",
      reviewStatus: "approved",
      createdAt: fixedNow,
      updatedAt: fixedNow,
    },
    {
      id: "term-vi-1",
      glossaryId,
      conceptId,
      locale: "vi-VN",
      term: "Đại lý",
      isPrimary: false,
      description: "",
      note: "",
      partOfSpeech: "Noun",
      gender: null,
      termType: "full form",
      status: "draft",
      caseSensitive: false,
      forbidden: false,
      provenance: "native",
      reviewStatus: "unreviewed",
      createdAt: fixedNow,
      updatedAt: fixedNow,
    },
  ],
};

const conceptsFixture = [conceptFixture];
const onConceptUpdate = fn();
const onTermDelete = fn();

const meta = {
  title: "App/Glossaries/Native detail",
  component: NativeGlossaryDetail,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    organizationSlug: "acme",
    glossaryId,
    canManageGlossaries: true,
  },
  decorators: [
    (Story) => (
      <AppShellStoreProvider defaultNavigationGroups={[]}>
        <Story />
      </AppShellStoreProvider>
    ),
  ],
} satisfies Meta<typeof NativeGlossaryDetail>;

export default meta;
type Story = StoryObj<typeof meta>;

const attachedProjectsFixture = [
  {
    projectId: "project-1",
    projectName: "Marketing site",
    priority: 0,
    sourceLocale: "en-US",
    targetLocales: ["vi-VN"],
    externalUrl: null,
  },
];
const assignableProjectsFixture = [
  { id: "project-1", name: "Marketing site", sourceLocale: "en-US" },
  { id: "project-2", name: "Help center", sourceLocale: "en-US" },
  { id: "project-3", name: "French catalog", sourceLocale: "fr-FR" },
];

const detailHandlers = createGlossaryDetailMswHandlers({
  glossary: glossaryFixture,
  concepts: conceptsFixture,
  attachedProjects: attachedProjectsFixture,
  projects: assignableProjectsFixture,
  onConceptUpdate,
  onTermDelete,
});

export const ConceptList: Story = {
  parameters: {
    msw: { handlers: detailHandlers },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/glossaries/${glossaryId}`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Product terminology" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Glossaries" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Activity" })).toHaveAttribute(
      "href",
      `/org/acme/glossaries/${glossaryId}/history`,
    );
    await expect(canvas.getByText("Used in")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Marketing site" })).toHaveAttribute(
      "href",
      "/org/acme/projects/project-1",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Assign project" }));
    await expect(await canvas.findByRole("menuitem", { name: "Help center" })).toBeInTheDocument();
    await expect(
      canvas.queryByRole("menuitem", { name: "French catalog" }),
    ).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
    await expect(canvas.getByRole("menuitem", { name: "Delete glossary" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    const nameInput = canvas.getByRole("textbox", { name: "Edit glossary name" });
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Canceled terminology");
    await userEvent.keyboard("{Escape}");
    await expect(nameInput).toHaveValue("Product terminology");
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, "Updated terminology");
    await userEvent.keyboard("{Enter}");
    await expect(
      await canvas.findByRole("heading", { name: "Updated terminology" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("Agency")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Add term" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /^Filters/ }));
    const filtersDialog = await canvas.findByRole("dialog", { name: "Filter concepts" });
    await expect(within(filtersDialog).getByLabelText("Languages")).toHaveTextContent(
      "Languages: All",
    );
    await expect(within(filtersDialog).getByLabelText("Last modified")).toHaveTextContent(
      "Last modified: All",
    );
    await expect(within(filtersDialog).getByLabelText("Part of speech")).toHaveTextContent(
      "Part of speech: All",
    );
    await expect(within(filtersDialog).getByLabelText("Type")).toHaveTextContent("Type: All");
    await expect(within(filtersDialog).getByLabelText("Status")).toHaveTextContent("Status: All");
    await expect(within(filtersDialog).getByLabelText("Gender")).toHaveTextContent("Gender: All");
    await expect(within(filtersDialog).getByLabelText("Author")).toHaveTextContent("Author: All");
    await userEvent.click(within(filtersDialog).getByLabelText("Author"));
    await expect(await canvas.findByText("Ada Lovelace")).toBeInTheDocument();
    await expect(await canvas.findByText("Grace Hopper")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(within(filtersDialog).getByLabelText("Gender"));
    await userEvent.click(await canvas.findByRole("option", { name: "Feminine" }));
    await expect(within(filtersDialog).getByLabelText("Gender")).toHaveTextContent(
      "Gender: Feminine",
    );
    await userEvent.click(within(filtersDialog).getByRole("button", { name: "Apply" }));
    await expect(await canvas.findByRole("button", { name: /^Filters \(1\)/ })).toBeInTheDocument();
  },
};

const teamGlossaryFixture: GlossaryRecord = {
  ...glossaryFixture,
  name: "Product team terms",
  controlLevel: "team",
  teamId: "team-product-1",
  teamName: "Product",
};

function createListStoryParameters(
  glossary: GlossaryRecord,
  { canContribute = true }: { canContribute?: boolean } = {},
) {
  return {
    msw: {
      handlers: createGlossaryDetailMswHandlers({
        glossary,
        concepts: conceptsFixture,
        attachedProjects: attachedProjectsFixture,
        projects: assignableProjectsFixture,
        canContribute,
      }),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/glossaries/${glossaryId}`,
      },
    },
  };
}

export const TeamManagerConceptList: Story = {
  parameters: createListStoryParameters(teamGlossaryFixture),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Product team terms" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText(/· Product ·/)).toBeInTheDocument();
    await expect(canvas.queryByRole("combobox", { name: "Control" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Assign project" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
    await expect(canvas.getByRole("menuitem", { name: "Delete glossary" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect(canvas.getByRole("button", { name: "Add term" })).toBeInTheDocument();
  },
};

export const TeamTranslatorConceptList: Story = {
  args: {
    canManageGlossaries: false,
  },
  parameters: createListStoryParameters(teamGlossaryFixture, { canContribute: true }),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Product team terms" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText(/· Product ·/)).toBeInTheDocument();
    await expect(canvas.queryByRole("combobox", { name: "Control" })).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("textbox", { name: "Edit glossary name" }),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Assign project" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Add term" })).toBeInTheDocument();
  },
};

export const OrgTranslatorReadOnly: Story = {
  args: {
    canManageGlossaries: false,
  },
  parameters: createListStoryParameters(glossaryFixture, { canContribute: false }),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Product terminology" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("View only.")).toBeInTheDocument();
    await expect(canvas.queryByRole("combobox", { name: "Control" })).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("textbox", { name: "Edit glossary name" }),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Add term" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("checkbox", { name: /^Select/ })).not.toBeInTheDocument();
  },
};

export const ConceptDetail: Story = {
  render: (args) => <GlossaryConceptDetail {...args} conceptId={conceptId} />,
  parameters: {
    msw: { handlers: detailHandlers },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/glossaries/${glossaryId}/concepts/${conceptId}`,
      },
    },
  },
  play: async ({ canvas, canvasElement }) => {
    const primaryTermInput = canvas.getByRole("textbox", { name: "Primary term" });
    await expect(primaryTermInput).toHaveValue("Agency");
    await expect(primaryTermInput).toHaveAttribute("readonly");
    const sourceTermInput = canvas
      .getAllByDisplayValue("Agency")
      .find((element) => element !== primaryTermInput);
    if (!sourceTermInput) throw new Error("Source term input not found");
    await userEvent.clear(sourceTermInput);
    await userEvent.type(sourceTermInput, "Agency updated");
    await expect(primaryTermInput).toHaveValue("Agency updated");
    await expect(await canvas.findByDisplayValue("Đại lý")).toBeInTheDocument();
    await expect(canvas.getByText("vi-VN")).toBeInTheDocument();
    await expect(canvas.getByText("SOURCE")).toBeInTheDocument();
    await expect(canvasElement.querySelector('[class*="overflow-y-auto"]')).toBeTruthy();
    await expect(canvas.getAllByText("Technical").length).toBeGreaterThan(0);
    await expect(canvas.getByText("Draft")).toBeInTheDocument();
    const addTermButtons = canvas.getAllByRole("button", { name: "Add term" });
    await expect(addTermButtons.length).toBeGreaterThan(0);
    await userEvent.click(addTermButtons[0]!);
    const localeDialog = canvas.getByRole("dialog", { name: "Choose a language" });
    await expect(localeDialog).toBeInTheDocument();
    await expect(localeDialog.querySelector('[class*="max-h-"]')).toBeTruthy();
    await expect(canvas.getByRole("button", { name: /French/ })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /French/ }));
    await expect(canvas.getByRole("button", { name: "Save changes" })).toBeDisabled();

    const termInput = canvas.getByDisplayValue("Đại lý");
    const termRow = termInput.closest("tr");
    await expect(termRow?.querySelector(".bg-success-solid")).toBeNull();
    await userEvent.type(termInput, " updated");
    await expect(canvas.getByRole("button", { name: "Save changes" })).toBeEnabled();
    await waitFor(() => {
      void expect(termRow?.querySelector(".bg-success-solid")).toBeTruthy();
    });

    const expandTermButton = termRow?.querySelector<HTMLButtonElement>(
      'button[aria-label="Expand term details"]',
    );
    if (!expandTermButton) throw new Error("Term details button not found");
    await userEvent.click(expandTermButton);
    await userEvent.click(canvas.getByRole("button", { name: "Delete term" }));
    const deleteDialog = canvas.getByRole("dialog", { name: "Delete this term?" });
    await userEvent.click(within(deleteDialog).getByRole("button", { name: "Delete term" }));
    await expect(canvas.queryByDisplayValue("Đại lý updated")).not.toBeInTheDocument();
    await expect(onTermDelete).not.toHaveBeenCalled();
    await expect(canvas.getByRole("button", { name: "Save changes" })).toBeEnabled();
    await expect(onConceptUpdate).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      void expect(onConceptUpdate).toHaveBeenCalledWith(["term-en-1"]);
    });
  },
};

export const ConceptCreationWithTerms: Story = {
  render: (args) => <GlossaryConceptDetail {...args} conceptId="new" />,
  parameters: {
    msw: { handlers: detailHandlers },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/glossaries/${glossaryId}/concepts/new`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Add term" })).toBeInTheDocument();
    const primaryTermInput = canvas.getByRole("textbox", { name: "Primary term" });
    const sourceTermInput = canvas.getAllByPlaceholderText("Term")[0]!;
    await userEvent.type(sourceTermInput, "Checkout");
    await expect(primaryTermInput).toHaveValue("Checkout");
    const addTermButton = canvas.getByRole("button", { name: "Add term" });
    await expect(addTermButton).toBeEnabled();
    await userEvent.click(addTermButton);
    await userEvent.click(canvas.getByRole("button", { name: /French/ }));
    await expect(canvas.getByText("French")).toBeInTheDocument();
    await expect(canvas.getByPlaceholderText("Term")).toBeInTheDocument();
  },
};

function statusTerm(
  concept: string,
  id: string,
  locale: string,
  term: string,
  status: GlossaryConceptRecord["terms"][number]["status"],
  forbidden = false,
): GlossaryConceptRecord["terms"][number] {
  return {
    ...conceptFixture.terms[0]!,
    id,
    conceptId: concept,
    locale,
    term,
    isPrimary: false,
    status,
    forbidden,
  };
}

function statusConcept(
  id: string,
  primaryTerm: string,
  terms: GlossaryConceptRecord["terms"],
): GlossaryConceptRecord {
  return { ...conceptFixture, id, primaryTerm, terms };
}

const multilingualGlossaryFixture: GlossaryRecord = {
  ...glossaryFixture,
  description: "Core product vocabulary",
  localeCoverage: ["en-US", "fr-FR", "de-DE", "es-ES", "ja-JP"],
  languages: [
    { locale: "en-US", name: "English (US)", isSource: true },
    { locale: "fr-FR", name: "French (France)", isSource: false },
    { locale: "de-DE", name: "German (Germany)", isSource: false },
    { locale: "es-ES", name: "Spanish (Spain)", isSource: false },
    { locale: "ja-JP", name: "Japanese (Japan)", isSource: false },
  ],
};

const termStatusConceptsFixture = [
  statusConcept("concept-sign-in", "Sign in", [
    statusTerm("concept-sign-in", "si-en", "en-US", "Sign in", "preferred"),
    statusTerm("concept-sign-in", "si-en-2", "en-US", "Login", "not_recommended", true),
    statusTerm("concept-sign-in", "si-fr", "fr-FR", "Se connecter", "preferred"),
    statusTerm("concept-sign-in", "si-de", "de-DE", "Anmelden", "preferred"),
    statusTerm("concept-sign-in", "si-es", "es-ES", "Iniciar sesión", "preferred"),
  ]),
  statusConcept("concept-cart", "Shopping cart", [
    statusTerm("concept-cart", "sc-en", "en-US", "Shopping cart", "preferred"),
    statusTerm("concept-cart", "sc-fr", "fr-FR", "Panier", "preferred"),
    statusTerm("concept-cart", "sc-de", "de-DE", "Warenkorb", "preferred"),
    statusTerm("concept-cart", "sc-de-2", "de-DE", "Einkaufswagen", "obsolete"),
  ]),
  statusConcept("concept-billing", "Billing settings", [
    statusTerm("concept-billing", "bs-en", "en-US", "Billing settings", "preferred"),
    statusTerm("concept-billing", "bs-fr", "fr-FR", "Paramètres de facturation", "preferred"),
    statusTerm("concept-billing", "bs-fr-2", "fr-FR", "Réglages de facturation", "admitted"),
  ]),
];

export const TermStatuses: Story = {
  parameters: {
    msw: {
      handlers: createGlossaryDetailMswHandlers({
        glossary: multilingualGlossaryFixture,
        concepts: termStatusConceptsFixture,
        attachedProjects: attachedProjectsFixture,
        projects: assignableProjectsFixture,
      }),
    },
    nextjs: {
      appDirectory: true,
      navigation: { pathname: `/org/acme/glossaries/${glossaryId}` },
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Se connecter")).toBeInTheDocument();
    await expect(canvas.getByRole("columnheader", { name: "French (France)" })).toBeInTheDocument();
    await expect(
      canvas.queryByRole("columnheader", { name: "Japanese (Japan)" }),
    ).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Languages (3 of 4)" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Forbidden\s*1$/ })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Deprecated\s*1$/ })).toBeInTheDocument();
    await expect(canvas.getAllByText("Missing").length).toBeGreaterThan(0);

    await userEvent.click(canvas.getByRole("checkbox", { name: "Select Sign in" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select Shopping cart" }));
    const toolbar = canvas.getByRole("toolbar", { name: "2 selected" });
    await userEvent.click(within(toolbar).getByRole("button", { name: "Delete" }));
    const dialog = await within(document.body).findByRole("alertdialog", {
      name: "Delete 2 concepts?",
    });
    await expect(within(dialog).getByText("Shopping cart")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete 2 concepts" }));
    await waitFor(() => expect(canvas.queryByText("Se connecter")).not.toBeInTheDocument());
    await expect(canvas.getByText("Paramètres de facturation")).toBeInTheDocument();
  },
};

export const LoadingConceptList: Story = {
  parameters: {
    msw: {
      handlers: createGlossaryDetailMswHandlers({
        glossary: glossaryFixture,
        concepts: conceptsFixture,
        conceptsLoading: true,
      }),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/glossaries/${glossaryId}`,
      },
    },
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      void expect(canvasElement.querySelector('[aria-busy="true"]')).toBeTruthy();
    });
    await expect(canvasElement.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(
      0,
    );
  },
};

export const LoadingConceptDetail: Story = {
  render: (args) => <GlossaryConceptDetail {...args} conceptId={conceptId} />,
  parameters: {
    msw: {
      handlers: createGlossaryDetailMswHandlers({
        glossary: glossaryFixture,
        concepts: conceptsFixture,
        conceptsLoading: true,
      }),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/glossaries/${glossaryId}/concepts/${conceptId}`,
      },
    },
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      void expect(canvasElement.querySelector('[aria-busy="true"]')).toBeTruthy();
    });
    await expect(canvasElement.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(
      0,
    );
  },
};
