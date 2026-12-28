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
import { http, HttpResponse } from "msw";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import type {
  GlossaryConceptRecord,
  GlossaryHistoryEventRecord,
  GlossaryRecord,
} from "@/lib/glossary/glossary-api.schema";
import type {
  GlossaryConceptSnapshot,
  GlossaryProposal,
  GlossaryTermCandidate,
} from "@/lib/go-svc/go-svc-client.types";
import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";

import { createGlossaryDetailMswHandlers } from "./glossary-detail-page-content-msw-handlers";
import { GlossaryConceptDetail } from "./glossary-concept-detail";
import { GlossaryConceptHistoryPage } from "./glossary-concept-history-page";
import { NativeGlossaryDetail } from "./native-glossary-detail";
import type { GlossaryTab } from "@/packages/glossaries/editing-glossaries/glossary-tabs";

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
const onPropose = fn();
const onAcceptTerms = fn();
const onReview = fn();
const onProjectsSave = fn();
const onRestore = fn();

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
    await expect(await canvas.findByRole("link", { name: "Glossaries" })).toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: "Activity" })).toHaveAttribute(
      "href",
      `/org/acme/glossaries/${glossaryId}?tab=activity`,
    );
    await expect(await canvas.findByText("Used in")).toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: "Marketing site" })).toHaveAttribute(
      "href",
      "/org/acme/projects/project-1",
    );
    await expect(
      await canvas.findByRole("button", { name: "Manage projects" }),
    ).toBeInTheDocument();
    await userEvent.click(await canvas.findByRole("button", { name: "More actions" }));
    await expect(
      await within(document.body).findByRole("menuitem", { name: "Delete glossary" }),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    const nameInput = await canvas.findByRole("textbox", { name: "Edit glossary name" });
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
    await expect(await canvas.findByRole("button", { name: "Add term" })).toBeInTheDocument();
    const page = within(document.body);
    await userEvent.click(await canvas.findByRole("button", { name: "Filter" }));
    await userEvent.click(await page.findByRole("menuitem", { name: "Author" }));
    await expect(
      await page.findByRole("menuitemradio", { name: "Ada Lovelace" }),
    ).toBeInTheDocument();
    await expect(page.getByRole("menuitemradio", { name: "Grace Hopper" })).toBeInTheDocument();
    await userEvent.click(page.getByRole("menuitem", { name: "Gender" }));
    await userEvent.click(await page.findByRole("menuitemradio", { name: "Feminine" }));
    await userEvent.keyboard("{Escape}{Escape}");
    await expect(
      await canvas.findByRole("button", { name: "Gender: Feminine. Change" }),
    ).toBeInTheDocument();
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
  options: Partial<Parameters<typeof createGlossaryDetailMswHandlers>[0]> = {},
  tab?: GlossaryTab,
) {
  return {
    msw: {
      handlers: createGlossaryDetailMswHandlers({
        glossary,
        concepts: conceptsFixture,
        attachedProjects: attachedProjectsFixture,
        projects: assignableProjectsFixture,
        ...options,
      }),
    },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/acme/glossaries/${glossaryId}`,
        ...(tab ? { query: { tab } } : {}),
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
    await expect(canvas.getByText(/· Product$/)).toBeInTheDocument();
    await expect(canvas.queryByRole("combobox", { name: "Control" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Manage projects" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "More actions" }));
    await expect(
      await within(document.body).findByRole("menuitem", { name: "Delete glossary" }),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect(canvas.getByRole("button", { name: "Add term" })).toBeInTheDocument();
  },
};

const termCandidatesFixture: GlossaryTermCandidate[] = [
  {
    term: "translation memory",
    occurrences: 42,
    strings: 38,
    examples: [
      {
        before: "Import a ",
        match: "translation memory",
        after: " to reuse past translations.",
        projectName: "Marketing site",
        sourcePath: "locales/en/product.json",
        key: "memory.import",
      },
      {
        before: "Your ",
        match: "Translation memory",
        after: " is ready.",
        projectName: "Help center",
        sourcePath: "articles/getting-started.md",
        key: "memory.ready",
      },
    ],
  },
  {
    term: "workspace",
    occurrences: 27,
    strings: 25,
    examples: [
      {
        before: "Invite people to your ",
        match: "workspace",
        after: " and choose what they can do.",
        projectName: "Marketing site",
        sourcePath: "locales/en/settings.json",
        key: "members.invite",
      },
    ],
  },
  {
    term: "Learn more",
    occurrences: 4,
    strings: 4,
    examples: [
      {
        before: "",
        match: "Learn more",
        after: "",
        projectName: "Marketing site",
        sourcePath: "locales/en/product.json",
        key: "cta.more",
      },
    ],
  },
];

/** Terms found in the linked projects, to add to the glossary or to ignore. */
export const FindTerms: Story = {
  parameters: createListStoryParameters(
    glossaryFixture,
    { termCandidates: termCandidatesFixture, onAcceptTerms },
    "find",
  ),
  play: async ({ canvas }) => {
    onAcceptTerms.mockClear();
    const page = within(document.body);
    await expect(await canvas.findByText("3 terms found")).toBeInTheDocument();
    await userEvent.click(
      canvas.getByRole("button", { name: "1 more example for translation memory" }),
    );
    await expect(canvas.getByText(/articles\/getting-started\.md/)).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Ignore Learn more" }));
    await waitFor(() => expect(canvas.getByText("Ignored")).toBeVisible());
    await expect(canvas.getByRole("button", { name: "Undo ignoring Learn more" })).toBeVisible();
    await userEvent.click(await canvas.findByRole("button", { name: "Ignored terms (1)" }));
    const dialog = await page.findByRole("dialog", { name: "Ignored terms" });
    await userEvent.click(
      await within(dialog).findByRole("button", { name: "Bring back Learn more" }),
    );
    await expect(await within(dialog).findByText("No ignored terms")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await expect(await canvas.findByRole("checkbox", { name: "Select Learn more" })).toBeVisible();

    await userEvent.click(canvas.getByRole("checkbox", { name: "Select workspace" }));
    await expect(canvas.getByText("1 selected")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(onAcceptTerms).toHaveBeenCalledWith(["workspace"]));
    await expect(await canvas.findByText("2 terms found")).toBeInTheDocument();
  },
};

export const TeamTranslatorConceptList: Story = {
  args: {
    canManageGlossaries: false,
  },
  parameters: createListStoryParameters(teamGlossaryFixture, {
    canReview: false,
    onPropose,
  }),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("heading", { name: "Product team terms" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText(/· Product$/)).toBeInTheDocument();
    await expect(canvas.queryByRole("combobox", { name: "Control" })).not.toBeInTheDocument();
    await expect(
      canvas.queryByRole("textbox", { name: "Edit glossary name" }),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Manage projects" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Add term" })).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Propose term" }));
    const popover = await within(document.body).findByRole("dialog", { name: "Propose term" });
    await userEvent.type(within(popover).getByLabelText(/^Source term/), "Reseller");
    await userEvent.type(within(popover).getByLabelText("Translation"), "Nhà bán lại");
    await userEvent.type(within(popover).getByLabelText("Why this term?"), "Used in contracts");
    await userEvent.click(within(popover).getByRole("button", { name: "Send for review" }));
    await waitFor(() =>
      expect(onPropose).toHaveBeenCalledWith({
        sourceTerm: "Reseller",
        translation: "Nhà bán lại",
        locale: "vi-VN",
        source: "contributor",
        reason: "Used in contracts",
      }),
    );
    await waitFor(async () => {
      // The list is dimmed until it has loaded again.
      await expect(document.querySelector("[aria-busy='true']")).toBeNull();
    });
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
  play: async ({ canvas }) => {
    const primaryTermInput = await canvas.findByRole("textbox", { name: "Primary term" });
    await expect(primaryTermInput).toHaveValue("Agency");
    await expect(primaryTermInput).toHaveAttribute("readonly");
    // The languages load after the concept.
    const sourceTermInput = await waitFor(() => {
      const input = canvas
        .getAllByDisplayValue("Agency")
        .find((element) => element !== primaryTermInput);
      if (!input) throw new Error("Source term input not found");
      return input;
    });
    await userEvent.clear(sourceTermInput);
    await userEvent.type(sourceTermInput, "Agency updated");
    await expect(primaryTermInput).toHaveValue("Agency updated");
    await expect(await canvas.findByDisplayValue("Đại lý")).toBeInTheDocument();
    await expect(await canvas.findAllByText("vi-VN")).not.toHaveLength(0);
    await expect(await canvas.findByText("SOURCE")).toBeInTheDocument();
    await expect(await canvas.findAllByText("Draft")).not.toHaveLength(0);
    const addTermButtons = await canvas.findAllByRole("button", { name: "Add term" });
    await expect(addTermButtons.length).toBeGreaterThan(0);
    await userEvent.click(addTermButtons[0]!);
    const localeDialog = await within(document.body).findByRole("dialog", {
      name: "Choose a language",
    });
    await expect(localeDialog).toBeInTheDocument();
    // However many languages there are, it stays on the screen.
    await expect(localeDialog.getBoundingClientRect().height).toBeLessThan(window.innerHeight);
    await expect(
      await within(document.body).findByRole("button", { name: /French \(France\)/ }),
    ).toBeInTheDocument();
    await userEvent.click(
      await within(document.body).findByRole("button", { name: /French \(France\)/ }),
    );
    await expect(await canvas.findByRole("button", { name: "Save changes" })).toBeEnabled();

    const termInput = await canvas.findByDisplayValue("Đại lý");
    const termRow = termInput.closest("tr");
    await expect(termRow?.querySelector(".bg-success-solid")).toBeNull();
    await userEvent.type(termInput, " updated");
    await expect(await canvas.findByRole("button", { name: "Save changes" })).toBeEnabled();
    await waitFor(() => {
      void expect(termRow?.querySelector(".bg-success-solid")).toBeTruthy();
    });

    const expandTermButton = termRow?.querySelector<HTMLButtonElement>(
      'button[aria-label="Expand term details"]',
    );
    if (!expandTermButton) throw new Error("Term details button not found");
    await userEvent.click(expandTermButton);
    await userEvent.click(await canvas.findByRole("button", { name: "Delete" }));
    await expect(await canvas.findByText("Deleted when you save")).toBeInTheDocument();
    await expect(canvas.queryByDisplayValue("Đại lý updated")).not.toBeInTheDocument();
    await expect(onTermDelete).not.toHaveBeenCalled();
    await expect(await canvas.findByRole("button", { name: "Save changes" })).toBeEnabled();
    await expect(onConceptUpdate).not.toHaveBeenCalled();
    await userEvent.click(await canvas.findByRole("button", { name: "Save changes" }));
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
    await expect(await canvas.findByRole("heading", { name: "Add term" })).toBeInTheDocument();
    const primaryTermInput = await canvas.findByRole("textbox", { name: "Primary term" });
    const sourceTermInput = (await canvas.findAllByPlaceholderText("Term"))[0]!;
    await userEvent.type(sourceTermInput, "Checkout");
    await expect(primaryTermInput).toHaveValue("Checkout");
    // The first one adds a language; the ones below it add a term to their own language.
    const addTermButton = (await canvas.findAllByRole("button", { name: "Add term" }))[0]!;
    await expect(addTermButton).toBeEnabled();
    await userEvent.click(addTermButton);
    await userEvent.click(
      await within(document.body).findByRole("button", { name: /French \(France\)/ }),
    );
    await expect(await canvas.findByText("French (France)")).toBeInTheDocument();
    await waitFor(async () =>
      expect(await canvas.findAllByPlaceholderText("Term")).toHaveLength(2),
    );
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
    const toolbar = canvas.getByRole("toolbar", { name: "Actions for selected rows" });
    await expect(within(toolbar).getByText("2 selected")).toBeInTheDocument();
    await userEvent.click(within(toolbar).getByRole("button", { name: "Delete" }));
    const dialog = await within(document.body).findByRole("alertdialog", {
      name: "Delete 2 concepts?",
    });
    await expect(within(dialog).getByText(/^Shopping cart · \d+ terms?$/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete 2 concepts" }));
    await waitFor(() => expect(canvas.queryByText("Se connecter")).not.toBeInTheDocument());
    await expect(canvas.getByText("Paramètres de facturation")).toBeInTheDocument();
  },
};

const savedView = {
  list: "glossary-concepts",
  projectId: null,
  description: "",
  createdAt: "2026-12-24T00:00:00Z",
  updatedAt: "2026-12-24T00:00:00Z",
};

/** The person's views sit above the term statuses, and hold a status, the search and the filters. */
export const SavedViews: Story = {
  parameters: {
    ...ConceptList.parameters,
    msw: {
      handlers: createGlossaryDetailMswHandlers({
        glossary: glossaryFixture,
        concepts: conceptsFixture,
        savedViews: [
          {
            ...savedView,
            id: "view_replace",
            name: "Terms to replace",
            icon: { type: "icon", name: "warning", color: "butter" },
            state: { usageStatus: "deprecated" },
          },
          // This glossary has no Welsh, so its view doesn't show.
          { ...savedView, id: "view_welsh", name: "Welsh", icon: null, state: { locale: "cy" } },
        ],
      }),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Terms to replace" }));
    await expect(
      await canvas.findByRole("button", { name: "Terms to replace", pressed: true }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Deprecated/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(canvas.queryByRole("button", { name: "Welsh" })).toBeNull();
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

/** A deleted term goes on Save. Until then its row stays, with Undo. */
export const TermDeleted: Story = {
  ...ConceptDetail,
  play: async ({ canvas }) => {
    const group = within(await canvas.findByTestId("glossary-concept-locale-vi-VN"));
    await userEvent.click(await group.findByRole("button", { name: "Expand term details" }));
    const remove = async () =>
      userEvent.click(await group.findByRole("button", { name: "Delete" }));
    await remove();
    await userEvent.click(await group.findByRole("button", { name: "Undo deleting Đại lý" }));
    await expect(await group.findByDisplayValue("Đại lý")).toBeInTheDocument();
    await remove();
    await expect(await group.findByText("Deleted when you save")).toBeInTheDocument();
    await expect(within(document.body).queryByRole("alertdialog")).toBeNull();
    await expect(canvas.getByRole("button", { name: "Save changes" })).toBeEnabled();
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

const proposalsFixture: GlossaryProposal[] = [
  {
    termId: "proposal-1",
    conceptId: "concept-1",
    primaryTerm: "Shipping label",
    kind: "add_term",
    term: "Versandetikett",
    locale: "de-DE",
    status: "preferred",
    forbidden: false,
    source: "content_editor",
    reason: "The help center already uses it.",
    proposedBy: { userId: "user-2", displayName: "Lena Vogel", avatarUrl: null },
    createdAt: fixedNow,
  },
  {
    termId: "proposal-2",
    conceptId: "concept-2",
    primaryTerm: "Reseller",
    kind: "new_concept",
    term: "Revendeur",
    locale: "fr-FR",
    status: "preferred",
    forbidden: false,
    source: "contributor",
    reason: null,
    proposedBy: { userId: "user-3", displayName: "Marc Petit", avatarUrl: null },
    createdAt: fixedNow,
  },
  {
    termId: "proposal-3",
    conceptId: "concept-3",
    primaryTerm: "Checkout",
    kind: "add_term",
    term: "Zur Kasse",
    locale: "de-DE",
    status: "admitted",
    forbidden: false,
    source: "qa_check",
    reason: null,
    proposedBy: null,
    createdAt: fixedNow,
  },
];

export const Proposals: Story = {
  parameters: createListStoryParameters(
    glossaryFixture,
    { proposals: proposalsFixture, onReview },
    "proposals",
  ),
  play: async ({ canvas }) => {
    onReview.mockClear();
    const body = within(document.body);
    await expect(
      await canvas.findByText("Add to “Shipping label” as Preferred"),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: /^Proposals\s*3$/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Reject Revendeur" }));
    const popover = await body.findByRole("dialog", { name: "Reject this term?" });
    await userEvent.click(within(popover).getByRole("button", { name: "Wrong meaning" }));
    await userEvent.type(within(popover).getByLabelText("Note"), "This means a shop.");
    await userEvent.click(within(popover).getByRole("button", { name: "Reject" }));
    await waitFor(() =>
      expect(onReview).toHaveBeenLastCalledWith({
        termIds: ["proposal-2"],
        decision: "reject",
        reasonCode: "wrong_meaning",
        note: "This means a shop.",
      }),
    );
    await waitFor(() => expect(canvas.getByText("Rejected")).toBeVisible());
    await waitFor(() => expect(canvas.queryByText("Revendeur")).not.toBeInTheDocument());
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select all proposals" }));
    await userEvent.click(canvas.getByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(onReview).toHaveBeenLastCalledWith({
        termIds: ["proposal-1", "proposal-3"],
        decision: "approve",
      }),
    );
    await expect(await canvas.findByText("No terms to review")).toBeInTheDocument();
  },
};

export const ProposalsPending: Story = {
  parameters: createListStoryParameters(
    glossaryFixture,
    { proposals: proposalsFixture },
    "proposals",
  ),
};

export const ManageProjects: Story = {
  parameters: createListStoryParameters(glossaryFixture, {
    onProjectsSave,
    attachedProjects: [
      {
        ...attachedProjectsFixture[0]!,
        targetLocales: ["vi-VN", "es-ES"],
        glossaries: [
          { glossaryId: "glossary-2", name: "Brand terms", priority: 0, localeCoverage: [] },
          { glossaryId, name: "Product terminology", priority: 1, localeCoverage: [] },
        ],
      },
    ],
  }),
  play: async ({ canvas }) => {
    onProjectsSave.mockClear();
    const trigger = await canvas.findByRole("button", { name: "Manage projects" });
    await waitFor(() => expect(trigger).toBeEnabled());
    await userEvent.click(trigger);
    const dialog = await within(document.body).findByRole("dialog", { name: "Manage projects" });
    await expect(
      within(dialog).getByText(
        (_, element) =>
          element?.tagName === "P" &&
          /Spanish \(Spain\) missing · \S*\s*Vietnamese \(Vietnam\) covered/.test(
            element.textContent,
          ),
      ),
    ).toBeInTheDocument();
    const save = within(dialog).getByRole("button", { name: "Save projects" });
    await expect(save).toBeDisabled();
    const order = within(dialog).getByRole("button", {
      name: /^Show glossary order for Marketing site/,
    });
    await expect(order).toHaveTextContent("Priority 2 of 2");
    await userEvent.click(order);
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Move Product terminology up" }),
    );
    await expect(order).toHaveTextContent("Priority 1 of 2");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add Help center" }));
    await expect(
      within(dialog).queryByRole("button", { name: "Add French catalog" }),
    ).not.toBeInTheDocument();
    await userEvent.click(save);
    await waitFor(() =>
      expect(onProjectsSave).toHaveBeenCalledWith({
        attach: ["project-2"],
        detach: [],
        orders: [{ projectId: "project-1", glossaryIds: [glossaryId, "glossary-2"] }],
      }),
    );
    await waitFor(async () => {
      // The list is dimmed until it has loaded again.
      await expect(document.querySelector("[aria-busy='true']")).toBeNull();
    });
  },
};

export const Settings: Story = {
  parameters: createListStoryParameters(
    { ...glossaryFixture, requiredLocales: ["vi-VN", "fr-FR"] },
    { missingRequiredLocaleCount: 38 },
    "settings",
  ),
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText("38 concepts are missing a required language"),
    ).toBeInTheDocument();
    const caseSensitive = canvas.getByRole("switch", { name: "Case-sensitive" });
    await expect(caseSensitive).not.toBeChecked();
    await userEvent.click(caseSensitive);
    await waitFor(() => expect(caseSensitive).toBeChecked());
    const removeLanguage = await canvas.findByRole("button", {
      name: "Remove Vietnamese (Vietnam)",
    });
    await waitFor(() => expect(removeLanguage).toBeEnabled());
    await userEvent.click(removeLanguage);
    await waitFor(() =>
      expect(
        canvas.queryByRole("button", { name: "Remove Vietnamese (Vietnam)" }),
      ).not.toBeInTheDocument(),
    );
  },
};

const refused = () =>
  HttpResponse.json(
    { error: "forbidden", message: "Only the Product team can change this glossary." },
    { status: 403 },
  );

function withRefusal(
  parameters: ReturnType<typeof createListStoryParameters>,
  handler: ReturnType<typeof http.patch>,
) {
  return { ...parameters, msw: { handlers: [handler, ...parameters.msw.handlers] } };
}

/** The switch goes back, and the notice says so under that setting. */
export const SettingNotSaved: Story = {
  parameters: withRefusal(
    createListStoryParameters(
      { ...glossaryFixture, requiredLocales: ["vi-VN", "fr-FR"] },
      { missingRequiredLocaleCount: 38 },
      "settings",
    ),
    http.patch("*/v1/orgs/:organizationSlug/glossaries/:glossaryId", refused),
  ),
  play: async ({ canvas }) => {
    const caseSensitive = await canvas.findByRole("switch", { name: "Case-sensitive" });
    await userEvent.click(caseSensitive);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't save the settings");
    await waitFor(() => expect(caseSensitive).not.toBeChecked());
  },
};

/** The typed name stays, so people can copy it or try again. */
export const NameNotSaved: Story = {
  parameters: withRefusal(
    createListStoryParameters(glossaryFixture),
    http.patch("*/v1/orgs/:organizationSlug/glossaries/:glossaryId", refused),
  ),
  play: async ({ canvas }) => {
    const name = await canvas.findByRole("textbox", { name: "Edit glossary name" });
    await userEvent.clear(name);
    await userEvent.type(name, "Product and support terms");
    await userEvent.keyboard("{Enter}");
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Couldn't update the glossary name",
    );
    await expect(name).toHaveValue("Product and support terms");
  },
};

function historyEvent(
  id: string,
  overrides: Partial<GlossaryHistoryEventRecord>,
): GlossaryHistoryEventRecord {
  return {
    id,
    conceptId,
    termId: null,
    eventType: "updated",
    actorKind: "user",
    actorUserId: "user-1",
    actorCredentialId: null,
    actorDisplayName: "Ada Lovelace",
    version: 1,
    reason: null,
    changedFields: [],
    changes: [],
    attributes: {},
    occurredAt: fixedNow,
    primaryTerm: "Agency",
    conceptExists: true,
    ...overrides,
  };
}

const timelineRows = (canvasElement: HTMLElement) =>
  canvasElement.querySelectorAll('[data-slot="timeline-entry"]');

const historyFixture = [
  historyEvent("event-status", {
    category: "status",
    termId: "term-vi-1",
    term: "Đại lý",
    locale: "vi-VN",
    changedFields: ["status"],
    changes: [{ field: "status", before: "draft", after: "preferred" }],
    restorable: true,
  }),
  ...Array.from({ length: 6 }, (_, index) =>
    historyEvent(`event-definition-${index}`, {
      category: "concept",
      actorUserId: "user-2",
      actorDisplayName: "Lena Vogel",
      changedFields: ["definition"],
      changes: [{ field: "definition", before: `Draft ${5 - index}`, after: `Draft ${6 - index}` }],
      occurredAt: "2026-08-18T09:00:00.000Z",
      restorable: true,
    }),
  ),
  historyEvent("event-import", {
    category: "import",
    conceptId: null,
    eventType: "imported",
    attributes: { runId: "run-1", filename: "terms.csv", created: 12, updated: 3 },
    occurredAt: "2026-08-17T09:00:00.000Z",
  }),
];

export const Activity: Story = {
  parameters: createListStoryParameters(
    glossaryFixture,
    { historyEvents: historyFixture },
    "activity",
  ),
  play: async ({ canvas, canvasElement }) => {
    await expect(
      await canvas.findByText("imported terms.csv: 12 added, 3 updated"),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: "Report" })).toHaveAttribute(
      "href",
      `/org/acme/glossaries/${glossaryId}/imports/run-1`,
    );
    await userEvent.click(await canvas.findByRole("button", { name: "Filter" }));
    const page = within(document.body);
    await userEvent.click(await page.findByRole("menuitem", { name: "Type" }));
    await userEvent.click(await page.findByRole("menuitemcheckbox", { name: "Status changes" }));
    await waitFor(() => expect(timelineRows(canvasElement)).toHaveLength(1));
    await userEvent.click(await canvas.findByRole("button", { name: "Clear" }));
    await waitFor(() => expect(timelineRows(canvasElement)).toHaveLength(8));
  },
};

function snapshotFixture(definition: string, status: string) {
  return {
    concept: { ...conceptFixture, definition },
    terms: conceptFixture.terms.map((term) =>
      term.id === "term-vi-1" ? { ...term, status } : term,
    ),
  } as unknown as GlossaryConceptSnapshot;
}

export const ConceptHistory: Story = {
  render: (args) => <GlossaryConceptHistoryPage {...args} conceptId={conceptId} />,
  parameters: createListStoryParameters(glossaryFixture, {
    historyEvents: historyFixture.filter((event) => event.conceptId === conceptId),
    snapshots: {
      "event-status": snapshotFixture("Draft 6", "preferred"),
      "event-definition-0": snapshotFixture("Draft 6", "draft"),
    },
    onRestore,
  }),
  play: async ({ canvas }) => {
    onRestore.mockClear();
    await userEvent.click((await canvas.findAllByRole("button", { name: "Undo" }))[0]!);
    await waitFor(() => expect(onRestore).toHaveBeenCalledWith("event-status"));
    await userEvent.click(canvas.getByRole("button", { name: "Compare versions" }));
    const dialog = await within(document.body).findByRole("dialog", { name: "Compare versions" });
    const status = await within(dialog).findByRole("rowheader", { name: /status.*Changed/i });
    await expect(status.closest("tr")).toHaveTextContent(/Draft.*Preferred/);
  },
};

export const VersionNotRestored: Story = {
  render: (args) => <GlossaryConceptHistoryPage {...args} conceptId={conceptId} />,
  parameters: withRefusal(
    createListStoryParameters(glossaryFixture, {
      historyEvents: historyFixture.filter((event) => event.conceptId === conceptId),
    }),
    http.post(
      "*/v1/orgs/:organizationSlug/glossaries/:glossaryId/concepts/:conceptId/history/:eventId/restore",
      refused,
    ),
  ),
  play: async ({ canvas }) => {
    const [undo] = await canvas.findAllByRole("button", { name: "Undo" });
    await userEvent.click(undo!);
    const failure = await canvas.findByRole("alert");
    await expect(failure).toHaveTextContent("Couldn't restore this version");
    await expect(undo!.closest("li")).toContainElement(failure);
  },
};

export const DeleteConcept: Story = {
  ...ConceptDetail,
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Delete concept" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Delete Agency?" }));
    await expect(dialog.getByRole("button", { name: "Delete concept" })).toBeEnabled();
  },
};

export const DeleteConcepts: Story = {
  parameters: {
    ...TermStatuses.parameters,
    // Its own, because the story above deletes concepts from the ones it has.
    msw: {
      handlers: createGlossaryDetailMswHandlers({
        glossary: multilingualGlossaryFixture,
        concepts: termStatusConceptsFixture,
        attachedProjects: attachedProjectsFixture,
        projects: assignableProjectsFixture,
      }),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("checkbox", { name: "Select Sign in" }));
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select Shopping cart" }));
    const toolbar = canvas.getByRole("toolbar", { name: "Actions for selected rows" });
    await userEvent.click(within(toolbar).getByRole("button", { name: "Delete" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Delete 2 concepts?" }));
    await expect(dialog.getAllByRole("listitem")).toHaveLength(2);
  },
};
