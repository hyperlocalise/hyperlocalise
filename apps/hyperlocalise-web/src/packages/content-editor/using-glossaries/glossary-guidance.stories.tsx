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
import { expect, userEvent, waitFor, within } from "storybook/test";

import type { ContentEditorSegmentIntelligence } from "@/packages/strings/describing-strings/string-types";
import { DEFAULT_WORKSPACE_TEAM_SLUG } from "@/lib/teams/default-workspace-team-constants";

import {
  ContentEditorAddToGlossary,
  type ContentEditorAddToGlossaryRequests,
} from "./add-to-glossary";
import {
  ContentEditorEditGlossaryTermDialog,
  type ContentEditorGlossaryTermRequests,
} from "./edit-glossary-term";
import { editableResellerConcept } from "./glossary-term-changes.fixture";
import type { GlossaryLinkRenderer } from "./glossary-concept-card";
import { ContentEditorGlossaryGuidance } from "./glossary-guidance";
import {
  matchedGlossaryConceptFixture,
  picturedGlossaryConceptFixture,
  primaryTermFallbackGlossaryConceptFixture,
  sourceOnlyGlossaryConceptFixture,
  untranslatableGlossaryConceptFixture,
  amountSourceOnlyFixture,
  amountWithViTargetFixture,
} from "./glossary-concept-card.fixture";

const renderGlossaryLink: GlossaryLinkRenderer = ({ children, ...link }) => (
  <a {...link}>{children}</a>
);

const requests = {
  createGlossary: async ({ name }: { name: string }) => ({ id: "glossary-new", name }),
  createConcept: async () => undefined,
} satisfies ContentEditorAddToGlossaryRequests;

const teamProductId = "team-product";
const teamMarketingId = "team-marketing";
const teamLinguistsId = "team-linguists";
const teamDefaultId = "team-default";

const defaultTargetText = "Thẻ bảng điều khiển hiển thị số bản đánh giá còn cần duyệt.";
const emptyGlossarySource = "Dashboard card showing how many reviews still need approval.";
const glossaryEmptyTitle = `No glossary matches for "${emptyGlossarySource}"`;
const glossaryEmptyDescription = `No project glossary concepts match "${emptyGlossarySource}".`;

const conceptIntelligence: ContentEditorSegmentIntelligence = {
  glossaryTerms: [],
  glossaryConcepts: [
    matchedGlossaryConceptFixture,
    {
      id: "concept-review",
      glossaryId: "glossary-product",
      glossaryName: "Product UI",
      glossaryUrl: "/org/acme/glossaries/glossary-product",
      conceptUrl: "/org/acme/glossaries/glossary-product/concepts/concept-review",
      primaryTerm: "Review",
      translatable: true,
      sourceTerms: [{ id: "review-en", locale: "en", text: "Review", preferred: true }],
      targetTerms: [{ id: "review-vi", locale: "vi", text: "Đánh giá", preferred: true }],
    },
  ],
};

const meta = {
  title: "CAT/Glossary Guidance",
  component: ContentEditorGlossaryGuidance,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div className="h-[48rem] bg-background text-foreground">
        <Story />
      </div>
    ),
  ],
  args: {
    intelligence: conceptIntelligence,
    sourceText: emptyGlossarySource,
    targetText: defaultTargetText,
    isLoading: false,
    canEditTranslations: true,
    teamName: "Product",
    renderAddToGlossary: (form) => <ContentEditorAddToGlossary {...form} requests={requests} />,
    renderGlossaryLink,
  },
} satisfies Meta<typeof ContentEditorGlossaryGuidance>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Results: Story = {
  play: async ({ canvas }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(canvas.getAllByText("Reseller").length).toBeGreaterThan(0);
    await expect(canvas.getByText("Partner Program")).toBeInTheDocument();
    await expect(canvas.getByText("Product UI")).toBeInTheDocument();
    // No project team is set, so there is no team section to add concepts to.
    await expect(canvas.queryByRole("heading", { name: "Product" })).not.toBeInTheDocument();
    await expect(
      canvas.getByText("A company or individual authorized to resell our product."),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Đại lý")).toBeInTheDocument();
    await expect(canvas.getByText("Nhà bán lại")).toBeInTheDocument();
    const openGlossaryLinks = canvas.getAllByRole("link", { name: "Open glossary" });
    await expect(openGlossaryLinks).toHaveLength(2);
    await expect(openGlossaryLinks.map((link) => link.getAttribute("href"))).toEqual(
      expect.arrayContaining([
        "/org/acme/glossaries/glossary-partner",
        "/org/acme/glossaries/glossary-product",
      ]),
    );

    const openConceptLinks = canvas.getAllByRole("link", { name: "Open concept" });
    await expect(openConceptLinks).toHaveLength(2);
    await expect(openConceptLinks.map((link) => link.getAttribute("href"))).toEqual(
      expect.arrayContaining([
        "/org/acme/glossaries/glossary-partner/concepts/concept-reseller",
        "/org/acme/glossaries/glossary-product/concepts/concept-review",
      ]),
    );
    await expect(canvas.queryByRole("heading", { name: "Add concept" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Add concept" })).not.toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    isLoading: true,
  },
  play: async ({ canvas }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(
      canvas.getByRole("status", { name: "Checking the glossary for matches" }),
    ).toBeInTheDocument();
    await expect(canvas.queryByText("Partner Program")).not.toBeInTheDocument();
  },
};

export const Empty: Story = {
  args: {
    intelligence: {
      glossaryTerms: [],
      glossaryConcepts: [],
      translationMemoryMatches: [],
    },
  },
  play: async ({ canvas }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(canvas.getByText(glossaryEmptyTitle)).toBeInTheDocument();
    await expect(canvas.getByText(glossaryEmptyDescription)).toBeInTheDocument();
  },
};

/** The picture of a term shows with the card open or closed, and opens full size. */
export const ConceptWithPicture: Story = {
  args: {
    intelligence: {
      glossaryTerms: [],
      glossaryConcepts: [picturedGlossaryConceptFixture, matchedGlossaryConceptFixture],
    },
  },
  play: async ({ canvas, canvasElement }) => {
    const user = userEvent.setup();
    const picture = await canvas.findByRole("img", { name: "Bezel" });
    await expect(picture).toBeVisible();
    await user.click(canvas.getByRole("button", { name: /Bezel/, expanded: true }));
    await expect(picture).toBeVisible();
    await user.click(picture);
    const page = within(canvasElement.ownerDocument.body);
    const viewer = await page.findByRole("dialog", { name: "Bezel" });
    await waitFor(() => expect(viewer).toBeVisible());
    await user.keyboard("{Escape}");
  },
};

const untranslatableConceptIntelligence: ContentEditorSegmentIntelligence = {
  glossaryTerms: [],
  glossaryConcepts: [untranslatableGlossaryConceptFixture],
};

export const UntranslatableConcept: Story = {
  args: {
    intelligence: untranslatableConceptIntelligence,
  },
  play: async ({ canvas }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(canvas.getByText("Untranslatable")).toBeInTheDocument();
    await expect(canvas.queryByText("Hyperlocalise FR")).not.toBeInTheDocument();

    // The first concept opens on its own.
    await expect(canvas.getByRole("button", { expanded: true })).toBeInTheDocument();
    await expect(canvas.getByText("Brand name that must stay in English.")).toBeInTheDocument();
    await expect(canvas.queryByText("Hyperlocalise FR")).not.toBeInTheDocument();
  },
};

const sourceOnlyConceptIntelligence: ContentEditorSegmentIntelligence = {
  glossaryTerms: [],
  glossaryConcepts: [sourceOnlyGlossaryConceptFixture],
};

export const SourceOnlyConcept: Story = {
  args: {
    intelligence: sourceOnlyConceptIntelligence,
    targetLocale: "vi-VN",
    sourceLocale: "en-US",
  },
  play: async ({ canvas }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(canvas.getByText(glossaryEmptyTitle)).toBeInTheDocument();
    await expect(canvas.queryByText("Dashboard", { exact: true })).not.toBeInTheDocument();
  },
};

export const PrimaryTermFallback: Story = {
  args: {
    intelligence: {
      glossaryTerms: [],
      glossaryConcepts: [primaryTermFallbackGlossaryConceptFixture],
    },
    targetLocale: "vi-VN",
    sourceLocale: "en-US",
  },
  play: async ({ canvas }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(canvas.getByText(glossaryEmptyTitle)).toBeInTheDocument();
    await expect(canvas.queryByText("API", { exact: true })).not.toBeInTheDocument();
  },
};

export const ConceptOnlyEmpty: Story = {
  args: {
    intelligence: {
      glossaryTerms: [],
      glossaryConcepts: undefined,
    },
  },
  play: async ({ canvas }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(canvas.getByText(glossaryEmptyTitle)).toBeInTheDocument();
    await expect(canvas.queryByText("Dashboard", { exact: true })).not.toBeInTheDocument();
    await expect(canvas.queryByText("Bảng điều khiển", { exact: true })).not.toBeInTheDocument();
  },
};

export const AddToTeamGlossary: Story = {
  args: {
    sourceText: "Dashboard",
    targetText: "Bảng điều khiển",
    sourceLocale: "en",
    targetLocale: "vi",
    canContributeTeamGlossary: true,
    teamName: "Product",
    projectTeamId: teamProductId,
    contributorTeams: [
      { id: teamProductId, name: "Product" },
      { id: teamMarketingId, name: "Marketing" },
    ],
    teamGlossaries: [
      { id: "glossary-team-1", name: "Product team terms", teamId: teamProductId },
      { id: "glossary-team-2", name: "Marketing team terms", teamId: teamMarketingId },
    ],
  },
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(canvas.getByRole("heading", { name: "Product", level: 3 })).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Marketing", level: 3 })).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Add concept" })).toHaveLength(2);
    await expect(canvas.queryByRole("textbox", { name: "Primary term" })).not.toBeInTheDocument();
    await userEvent.click(canvas.getAllByRole("button", { name: "Add concept" })[0]!);
    await expect(canvas.getByRole("heading", { name: "Add concept" })).toBeInTheDocument();
    await expect(canvas.getByRole("textbox", { name: "Primary term" })).toHaveValue("Dashboard");
    await expect(canvas.getByText("Shared with Product.")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Team glossary/ })).toHaveTextContent(
      "Product team terms",
    );
    await expect(canvas.getByRole("button", { name: "Add concept" })).toBeEnabled();
    await expect(canvas.getAllByRole("combobox", { name: "Status" })[0]).toHaveTextContent(
      "Preferred",
    );
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: /^Team glossary/ }));
    await expect(await body.findByRole("option", { name: "Create new" })).toBeInTheDocument();
    await expect(
      body.queryByRole("option", { name: "Marketing team terms" }),
    ).not.toBeInTheDocument();
  },
};

export const AddToSingleTeamGlossary: Story = {
  args: {
    sourceText: "Dashboard",
    targetText: "Bảng điều khiển",
    sourceLocale: "en",
    targetLocale: "vi",
    canContributeTeamGlossary: true,
    teamName: "Product",
    projectTeamId: teamProductId,
    contributorTeams: [{ id: teamProductId, name: "Product" }],
    teamGlossaries: [{ id: "glossary-team-1", name: "Product team terms", teamId: teamProductId }],
  },
  play: async ({ canvas }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(canvas.getByRole("heading", { name: "Product", level: 3 })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Add concept" }));
    await expect(canvas.getByRole("heading", { name: "Add concept" })).toBeInTheDocument();
    await expect(canvas.getByText("Shared with Product.")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Team glossary/ })).toHaveTextContent(
      "Product team terms",
    );
    await expect(canvas.getByRole("button", { name: "Add concept" })).toBeEnabled();
  },
};

export const TeamSectionsWithOrgAndTeamMatches: Story = {
  args: {
    // Both concepts carry vi-VN terms, the string's language, so both show.
    intelligence: {
      ...conceptIntelligence,
      glossaryConcepts: conceptIntelligence.glossaryConcepts?.map((concept) =>
        concept.id === "concept-review"
          ? {
              ...concept,
              sourceTerms: concept.sourceTerms.map((term) => ({ ...term, locale: "en-US" })),
              targetTerms: concept.targetTerms.map((term) => ({ ...term, locale: "vi-VN" })),
            }
          : concept,
      ),
    },
    // Adding a concept needs both languages.
    sourceLocale: "en-US",
    targetLocale: "vi-VN",
    canContributeTeamGlossary: true,
    projectTeamId: teamProductId,
    contributorTeams: [
      { id: teamProductId, name: "Product" },
      { id: teamMarketingId, name: "Marketing" },
    ],
    teamGlossaries: [
      { id: "glossary-product", name: "Product UI", teamId: teamProductId },
      { id: "glossary-team-2", name: "Marketing team terms", teamId: teamMarketingId },
    ],
  },
  play: async ({ canvas }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(canvas.getByText("Partner Program")).toBeInTheDocument();
    // The concept names the term in its heading and in its term row.
    await expect(canvas.getAllByText("Reseller").length).toBeGreaterThan(0);
    await expect(canvas.getByRole("heading", { name: "Product", level: 3 })).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Marketing", level: 3 })).toBeInTheDocument();
    await expect(canvas.getAllByText("Review").length).toBeGreaterThan(0);
    await expect(canvas.getAllByRole("button", { name: "Add concept" })).toHaveLength(2);
    await expect(
      canvas.queryByText("Attach a team glossary to this project."),
    ).not.toBeInTheDocument();
  },
};

export const AddToTeamGlossaryEmpty: Story = {
  args: {
    sourceText: "Dashboard",
    targetText: "Bảng điều khiển",
    sourceLocale: "en",
    targetLocale: "vi",
    canContributeTeamGlossary: true,
    teamName: "Product",
    projectTeamId: teamProductId,
    contributorTeams: [{ id: teamProductId, name: "Product" }],
    teamGlossaries: [],
    intelligence: {
      glossaryTerms: [],
      glossaryConcepts: [],
      translationMemoryMatches: [],
    },
  },
  play: async ({ canvas }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(canvas.getByText("No matching terms for Product.")).toBeInTheDocument();
    await expect(canvas.getByText("Attach a team glossary to this project.")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Add concept" }));
    await expect(canvas.getByRole("button", { name: /^Team glossary/ })).toHaveTextContent(
      "Select team glossary",
    );
    await expect(canvas.getByRole("button", { name: "Add concept" })).toBeDisabled();
    await expect(canvas.getAllByRole("combobox", { name: "Status" })[0]).toHaveTextContent(
      "Preferred",
    );
  },
};

export const NamedTeamWithoutDefaultSection: Story = {
  args: {
    sourceText: "Amount",
    targetText: "Số tiền",
    sourceLocale: "en-US",
    targetLocale: "vi-VN",
    projectTeamId: teamDefaultId,
    projectTeamSlug: DEFAULT_WORKSPACE_TEAM_SLUG,
    contributorTeams: [{ id: teamLinguistsId, name: "Linguists" }],
    teamGlossaries: [
      { id: "glossary-linguists", name: "Internal Linguists", teamId: teamLinguistsId },
    ],
    intelligence: {
      glossaryTerms: [],
      glossaryConcepts: [],
      translationMemoryMatches: [],
    },
  },
  play: async ({ canvas }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(canvas.getByRole("heading", { name: "Linguists", level: 3 })).toBeInTheDocument();
    await expect(
      canvas.queryByText("Attach a team glossary to this project."),
    ).not.toBeInTheDocument();
    await expect(canvas.queryByText("No matching terms.", { exact: true })).not.toBeInTheDocument();
  },
};

export const FiltersSourceOnlyDuplicateConcepts: Story = {
  args: {
    sourceText: "Amount",
    targetText: "Số tiền",
    sourceLocale: "en-US",
    targetLocale: "vi-VN",
    contributorTeams: [{ id: teamLinguistsId, name: "Linguists" }],
    teamGlossaries: [
      { id: "glossary-linguists", name: "Internal Linguists", teamId: teamLinguistsId },
    ],
    intelligence: {
      glossaryTerms: [],
      glossaryConcepts: [amountWithViTargetFixture, amountSourceOnlyFixture],
      translationMemoryMatches: [],
    },
  },
  play: async ({ canvas }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    await expect(canvas.getByText("Số tiền")).toBeInTheDocument();
    // One concept is left: its heading and its source term row each name "Amount".
    await expect(canvas.getAllByText("Amount", { exact: true })).toHaveLength(2);
  },
};

export const LockedStringAddConcept: Story = {
  args: {
    sourceText: "Dashboard",
    targetText: "Bảng điều khiển",
    sourceLocale: "en",
    targetLocale: "vi",
    canContributeTeamGlossary: true,
    isTranslationLocked: true,
    teamName: "Product",
    projectTeamId: teamProductId,
    contributorTeams: [{ id: teamProductId, name: "Product" }],
    teamGlossaries: [{ id: "glossary-team-1", name: "Product team terms", teamId: teamProductId }],
  },
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => {
      void expect(canvas.getByRole("region", { name: "Glossary guidance" })).toBeInTheDocument();
    });
    const addButton = await canvas.findByRole("button", { name: "Add concept" });
    await expect(addButton).toHaveAttribute("aria-disabled", "true");
    await userEvent.hover(addButton.parentElement ?? addButton);
    const body = within(canvasElement.ownerDocument.body);
    await expect(
      await body.findByText("This string is locked. Unlock it to add a concept."),
    ).toBeInTheDocument();
  },
};

const ADDED_CONCEPT = {
  ...conceptIntelligence.glossaryConcepts![1]!,
  id: "concept-dashboard",
  glossaryId: "glossary-team-1",
  glossaryName: "Product team terms",
  primaryTerm: "Dashboard",
  sourceTerms: [{ id: "dashboard-en", locale: "en", text: "Dashboard", preferred: true }],
  targetTerms: [{ id: "dashboard-vi", locale: "vi", text: "Bảng điều khiển", preferred: true }],
};

/** The glossary loads again after a concept was added, and the new concept says so. */
export const ConceptAdded: Story = {
  args: AddToTeamGlossary.args,
  render: function Render(args) {
    const [state, setState] = useState<"before" | "loading" | "after">("before");
    return (
      <ContentEditorGlossaryGuidance
        {...args}
        isLoading={state === "loading"}
        intelligence={
          state === "after"
            ? {
                ...conceptIntelligence,
                glossaryConcepts: [...conceptIntelligence.glossaryConcepts!, ADDED_CONCEPT],
              }
            : conceptIntelligence
        }
        onGlossaryTermAdded={() => {
          setState("loading");
          window.setTimeout(() => setState("after"), 200);
        }}
      />
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "Add concept" })[0]!);
    await userEvent.click(await canvas.findByRole("button", { name: "Add concept" }));
    const card = await canvas.findByRole("button", { name: /Dashboard.*Added/ });
    await waitFor(() => expect(card).toBeVisible());
  },
};

const editableIntelligence = (target: string): ContentEditorSegmentIntelligence => ({
  ...conceptIntelligence,
  glossaryConcepts: conceptIntelligence.glossaryConcepts?.map((concept) =>
    concept === matchedGlossaryConceptFixture
      ? {
          ...concept,
          conceptId: "reseller",
          canEdit: true,
          targetTerms: concept.targetTerms.map((term) =>
            term.id === "reseller-vi-preferred" ? { ...term, text: target } : term,
          ),
        }
      : concept,
  ),
});

function EditableGuidance({ save }: { save?: ContentEditorGlossaryTermRequests["save"] }) {
  const [state, setState] = useState<"before" | "loading" | "after">("before");
  const [requests] = useState<ContentEditorGlossaryTermRequests>(() => ({
    load: async () => editableResellerConcept,
    save: save ?? (async () => undefined),
    deleteConcept: async () => undefined,
  }));
  return (
    <ContentEditorGlossaryGuidance
      renderGlossaryLink={renderGlossaryLink}
      renderEditGlossaryTerm={(dialog) => (
        <ContentEditorEditGlossaryTermDialog {...dialog} requests={requests} />
      )}
      isLoading={state === "loading"}
      intelligence={editableIntelligence(state === "after" ? "Nhà phân phối" : "Đại lý")}
      sourceText="Reseller"
      targetLocale="vi-VN"
      onGlossaryTermChanged={() => {
        setState("loading");
        window.setTimeout(() => setState("after"), 200);
      }}
    />
  );
}

/** Only the first concept is in a glossary that this person may change, so only it has pencils. */
export const EditableTerms: Story = {
  render: () => <EditableGuidance />,
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Edit Đại lý" })).toBeVisible();
    await expect(canvas.getAllByRole("button", { name: /^Edit / })).toHaveLength(3);
  },
};

export const EditTerm: Story = {
  render: () => <EditableGuidance />,
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Edit Đại lý" }));
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByRole("textbox", { name: "Term" })).toHaveValue("Đại lý");
    await expect(body.getByRole("button", { name: "Save" })).toBeDisabled();
  },
};

/** The concepts load again after a term was changed. They stay on screen, and the card says so. */
export const TermSaved: Story = {
  render: () => <EditableGuidance />,
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Edit Đại lý" }));
    const body = within(canvasElement.ownerDocument.body);
    const term = await body.findByRole("textbox", { name: "Term" });
    await userEvent.clear(term);
    await userEvent.type(term, "Nhà phân phối");
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await expect(await canvas.findByRole("button", { name: /Reseller.*Saved/ })).toBeVisible();
    await expect(canvas.getByText("Nhà phân phối")).toBeVisible();
  },
};

export const EditTermFailed: Story = {
  render: () => (
    <EditableGuidance
      save={async () => {
        throw new Error("This concept already has this term in this language");
      }}
    />
  ),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Edit Đại lý" }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.type(await body.findByRole("textbox", { name: "Term" }), " mới");
    await userEvent.click(body.getByRole("button", { name: "Save" }));
    await expect(await body.findByText("Couldn't save the term")).toBeVisible();
  },
};

/** A concept has no name without a term in the source language. */
export const DeleteLastSourceTerm: Story = {
  render: () => <EditableGuidance />,
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Edit Reseller" }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole("button", { name: "Delete concept" }));
    await expect(await body.findByRole("alertdialog")).toHaveTextContent("Delete Reseller?");
  },
};
