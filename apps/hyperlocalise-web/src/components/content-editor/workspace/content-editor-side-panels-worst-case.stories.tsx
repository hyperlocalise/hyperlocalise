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
import { useState, type ReactNode } from "react";
import { expect, fn, within } from "storybook/test";

import { ContentEditorEditorCommentsSection } from "@/packages/content-editor/commenting-on-strings/comments-section";
import {
  contentEditorEditorCommentsFixture,
  createCatEditorCommentsSegment,
} from "@/packages/content-editor/commenting-on-strings/comments.fixture";
import { ContentEditorFormatChecks } from "@/packages/content-editor/showing-checks/format-checks";
import {
  matchedGlossaryConceptFixture,
  untranslatableGlossaryConceptFixture,
} from "@/packages/content-editor/using-glossaries/glossary-concept-card.fixture";
import { ContentEditorWorkspaceAddToGlossary } from "@/components/content-editor/intelligence/content-editor-workspace-add-to-glossary";
import { renderGlossaryLink } from "@/components/content-editor/intelligence/render-glossary-link";
import { ContentEditorGlossaryGuidance } from "@/packages/content-editor/using-glossaries/glossary-guidance";
import { ContentEditorTmMatchList } from "@/packages/content-editor/reusing-translations/tm-match-list";
import { contentEditorIntelligenceFixture } from "@/components/content-editor/shared/content-editor.fixture";
import type {
  ContentEditorFormatCheck,
  ContentEditorGlossaryConcept,
  ContentEditorSegmentComment,
  ContentEditorTranslationMemoryMatch,
} from "@/packages/strings/describing-strings/string-types";
import { ContentEditorSideBySideInlineQa } from "@/packages/content-editor/showing-checks/row-checks";

type PanelData = {
  checks: ContentEditorFormatCheck[];
  concepts: ContentEditorGlossaryConcept[];
  matches: ContentEditorTranslationMemoryMatch[];
  comments: ContentEditorSegmentComment[];
  teamName: string;
};

const PASSED: ContentEditorFormatCheck[] = [
  { id: "icu", label: "Message format", status: "pass", message: "The message is valid." },
  { id: "tags", label: "Tags", status: "pass", message: "Every tag is there." },
  { id: "space", label: "Spaces", status: "pass", message: "No extra spaces." },
];

const DEMO: PanelData = {
  checks: [
    ...PASSED,
    {
      id: "spelling",
      label: "Spelling",
      category: "spelling",
      status: "warn",
      message: '"tahnh" may be misspelled. Suggestions: thanh, thành',
      relatedTokens: ["tahnh", "thanh"],
    },
    {
      id: "placeholder",
      label: "Placeholders",
      status: "fail",
      message: "{amount} is missing from the translation.",
    },
  ],
  concepts: [matchedGlossaryConceptFixture, untranslatableGlossaryConceptFixture],
  matches: contentEditorIntelligenceFixture.translationMemoryMatches ?? [],
  comments: contentEditorEditorCommentsFixture,
  teamName: "Product",
};

const LONG_KEY =
  "com.northwind.industries.holdings.onboarding.workspace_invitation.accept_button.label";

const WORST: PanelData = {
  checks: [
    ...Array.from({ length: 12 }, (_, index) => ({
      ...PASSED[index % PASSED.length]!,
      id: `passed-${index}`,
    })),
    {
      id: "guideline",
      label: "Guideline: Benachrichtigungseinstellungen und Datenschutzeinstellungen",
      status: "warn",
      message: `Use the formal address in ${LONG_KEY}, because the letter goes to customers who signed a contract, and leave out exclamation marks.`,
      passageText:
        "Address customers as “Sie”. Do not use exclamation marks, emoji or abbreviations in anything that is sent by post or shown on an invoice.",
    },
    {
      id: "url",
      label: "Links",
      status: "fail",
      message:
        "https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved is missing.",
    },
    { id: "short", label: "Length", status: "fail", message: "1,284 / 80" },
  ],
  concepts: [
    {
      ...matchedGlossaryConceptFixture,
      primaryTerm: "Benachrichtigungseinstellungen für Administratoren",
      glossaryName: "Northwind Industries Holdings legal and compliance terms",
      definition:
        "What an administrator may change for everyone in a workspace: which messages are sent, on which channel, and how often. Not the same as a person's own settings.",
      note: Array.from(
        { length: 9 },
        (_, index) =>
          `${index + 1}. Say who gets the message, on which channel, and what happens when nobody answers it in time.`,
      ).join("\n"),
      targetTerms: [
        {
          id: "long",
          locale: "vi-VN",
          text: "Cài đặt thông báo dành cho quản trị viên của không gian làm việc",
          status: "preferred",
          preferred: true,
          termType: "full_form",
          partOfSpeech: "noun",
          gender: "neuter",
        },
        {
          id: "rtl",
          locale: "ar",
          text: "إعدادات الإشعارات",
          status: "admitted",
          note: "فقط في القائمة الجانبية",
        },
        { id: "url", locale: "vi-VN", text: LONG_KEY, status: "not_recommended", forbidden: true },
      ],
    },
    { ...untranslatableGlossaryConceptFixture, primaryTerm: "K", definition: undefined },
  ],
  matches: [
    {
      id: "long",
      sourceText: `Open ${LONG_KEY} before you accept the invitation.`,
      targetText:
        "Thời gian dùng thử của bạn sẽ kết thúc. Hãy nâng cấp gói để tiếp tục sử dụng tất cả tính năng nâng cao mà không bị gián đoạn, và mời thêm đồng nghiệp vào không gian làm việc.",
      matchPercent: 74,
      needsReview: true,
      matchKind: "fuzzy",
      contextLabel: "Settings › Workspace › Members and permissions",
    },
    { id: "short", sourceText: "m", targetText: "p", matchPercent: 100, matchKind: "context" },
  ],
  comments: [
    {
      ...contentEditorEditorCommentsFixture[0]!,
      author: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
      text: `Is this right? https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments ${"The customer asked twice. ".repeat(12)}`,
    },
    { ...contentEditorEditorCommentsFixture[1]!, author: "J", text: "?" },
  ],
  teamName: "Internationalisation and Accessibility Programme Office",
};

const DATASETS = {
  demo: { label: "Demo data", data: DEMO },
  worst: { label: "Worst case", data: WORST },
  one: {
    label: "One",
    data: {
      ...DEMO,
      checks: PASSED.slice(0, 1),
      concepts: DEMO.concepts.slice(0, 1),
      matches: DEMO.matches.slice(0, 1),
      comments: DEMO.comments.slice(0, 1),
    },
  },
  empty: {
    label: "Empty",
    data: { checks: [], concepts: [], matches: [], comments: [], teamName: "Product" },
  },
} satisfies Record<string, { label: string; data: PanelData }>;
type Dataset = keyof typeof DATASETS;

function readDataset(): Dataset {
  const value = new URLSearchParams(window.location.search).get("data");
  return value && value in DATASETS ? (value as Dataset) : "demo";
}

function Panel({
  name,
  padded = true,
  children,
}: {
  name: string;
  padded?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={name}
      className="w-77 max-w-full shrink-0 border border-border bg-background text-foreground"
    >
      <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">{name}</p>
      <div className={padded ? "p-4" : undefined}>{children}</div>
    </section>
  );
}

function SidePanels() {
  const [dataset, setDataset] = useState<Dataset>(readDataset);
  const { checks, concepts, matches, comments, teamName } = DATASETS[dataset].data;

  return (
    <div className="flex min-h-svh flex-wrap items-start gap-4 bg-canvas p-4 pb-16" key={dataset}>
      <Panel name="QA checks">
        <ContentEditorFormatChecks checks={checks} onExplain={fn()} />
      </Panel>
      <Panel name="Under the translation">
        <ContentEditorSideBySideInlineQa
          formatChecks={checks}
          targetText="Tổng cộng tahnh toán"
          onFix={fn()}
        />
      </Panel>
      <Panel name="Glossary" padded={false}>
        <ContentEditorGlossaryGuidance
          renderGlossaryLink={renderGlossaryLink}
          intelligence={{ ...contentEditorIntelligenceFixture, glossaryConcepts: concepts }}
          sourceText="Resell"
          sourceLocale="en-US"
          targetLocale="vi-VN"
          teamName={teamName}
          projectTeamId="team-product"
          projectTeamSlug="product"
          canContributeTeamGlossary
          renderAddToGlossary={(form) => <ContentEditorWorkspaceAddToGlossary {...form} />}
        />
      </Panel>
      <Panel name="TM" padded={false}>
        <ContentEditorTmMatchList
          matches={matches}
          currentSourceText="Dashboard card showing how many reviews need approval."
          onUse={fn()}
        />
      </Panel>
      <Panel name="Comments">
        <ContentEditorEditorCommentsSection
          segment={createCatEditorCommentsSegment({ comments })}
          isLoading={false}
          canAddComment
          supportsIssueComments
          isPostingComment={false}
          isResolvingComment={false}
          resolvingCommentId={null}
          onAddComment={fn()}
          onResolveComment={fn()}
          variant="inspector"
        />
      </Panel>
      <div
        role="radiogroup"
        aria-label="Story data"
        className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 gap-0.5 rounded-full bg-[#e5e5e5] p-0.5 font-sans text-xs shadow"
      >
        {(Object.keys(DATASETS) as Dataset[]).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={dataset === value}
            className={
              dataset === value
                ? "rounded-full bg-white px-3 py-1 text-black shadow-sm"
                : "rounded-full px-3 py-1 text-black"
            }
            onClick={() => {
              const url = new URL(window.location.href);
              url.searchParams.set("data", value);
              window.history.replaceState(null, "", url);
              setDataset(value);
            }}
          >
            {DATASETS[value].label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Dev-only: flips the editor's side panels between demo data and the data that breaks them (`?data=`). */
const meta = {
  title: "CAT/Side panels worst case",
  component: SidePanels,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof SidePanels>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DataToggle: Story = {
  play: async ({ canvas }) => {
    const checks = within(canvas.getByRole("region", { name: "QA checks" }));
    const problems = checks.getAllByText(/^(Issue|Check)$/).map((status) => status.textContent);
    await expect(problems).toEqual(["Issue", "Check"]);

    // Checks that passed and every glossary concept can be read without a click.
    await expect(checks.getByText("No extra spaces.")).toBeVisible();
    await expect(canvas.getByText("Brand name that must stay in English.")).toBeVisible();
  },
};
