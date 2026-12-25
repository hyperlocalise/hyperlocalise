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
import { ContentEditorWorkspaceDetailsSections } from "@/components/content-editor/intelligence/content-editor-workspace-details-sections";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn } from "storybook/test";

import { contentEditorIntelligenceFixture } from "@/components/content-editor/shared/content-editor.fixture";
import type { ContentEditorSegmentIntelligence } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorDetailsKeySection } from "./content-editor-details-section-views";
import { ContentEditorKeyDetailsEditingContext } from "@/packages/content-editor/describing-keys/key-details";

const BASE: ContentEditorSegmentIntelligence = {
  ...contentEditorIntelligenceFixture,
  intent: undefined,
  locationBreadcrumb: undefined,
};

const DEMO: ContentEditorSegmentIntelligence = {
  ...BASE,
  productMeaning: "Button on the last step of checkout. Keep it under 20 characters.",
  agentContext: [
    "**What it is:** The label of the main button on the payment step.",
    "**Where/how it shows:** In the footer of the checkout page, beside the order total. It is disabled until a card is entered.",
    "**Translation guidance:**\n- Use a verb: people press it to pay.\n- They are charged right away, so avoid words that mean “continue”.\n- Keep it on one line.",
  ].join("\n\n"),
  componentName: "CheckoutFooter",
  filePath: "apps/web/src/checkout/checkout-footer.tsx",
  keyTags: ["checkout", "release-7"],
  designUrl: "https://www.figma.com/design/AbC123/Checkout-v3?node-id=12-34",
  maxLength: 20,
};

const WORST: ContentEditorSegmentIntelligence = {
  ...BASE,
  productMeaning:
    "Shown to admins **and** billing contacts. See https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved before changing. ".repeat(
      8,
    ),
  agentContext: [
    "**What it is:** The accessible name of the overflow menu in `WorkspaceInvitationAcceptanceBannerActions`, read by screen readers only. It is also reused as the tooltip on wide screens.",
    '**Where/how it shows:** `packages/mobile/android/app/src/main/java/com/northwind/industries/onboarding/WorkspaceInvitationAcceptanceBanner.kt:1284` renders it as "Benachrichtigungseinstellungen" when `{count, plural, one {# member} other {# members}}` is over one. The web app shows it in the header, where long labels wrap to three lines.',
    [
      "**Translation guidance:**",
      "- Keep `{inviterName}` and `{workspaceName}` exactly as they are; both can be long, right-to-left (نور الهدى عبد الرحمن) or empty.",
      "- `{count}` is a plural. Languages with more forms need every one: write *few* and *many* too.",
      "- Do not translate **Northwind Industries Holdings**.",
      "- “Accept” is the button elsewhere: `com.northwind.industries.holdings.onboarding.workspace_invitation.accept_button.label_when_invited_by_admin`.",
      "- Formal address in German and French, informal in Dutch.",
      "- The line under it says when the invitation expires, so leave out any date.",
    ].join("\n"),
  ].join("\n\n"),
  locationBreadcrumb:
    "Settings › Workspace › Members and permissions › Pending invitations › Invitation from an administrator",
  componentName: "WorkspaceInvitationAcceptanceBannerActions",
  filePath:
    "packages/mobile/android/app/src/main/java/com/northwind/industries/onboarding/WorkspaceInvitationAcceptanceBannerActionsViewModel.kt",
  keyTags: [
    "customer-feedback-from-enterprise-onboarding",
    "q3",
    "urgent",
    "needs-review",
    "legal",
    "mobile",
    "android",
    "a",
    "email",
    "release-7",
    "release-8",
    "billing",
  ],
  designUrl:
    "https://www.figma.com/design/AbC123/Q3-Board-Deck-%E2%80%94-FINAL-(revised)-v12-%5Bapproved-by-legal%5D?node-id=12-34",
  maxLength: 1_000_000,
};

const DATASETS = {
  beforeAi: {
    label: "Before AI",
    intelligence: {
      ...DEMO,
      agentContext: undefined,
      componentName: undefined,
      filePath: undefined,
    },
    targetText: "Thanh toán ngay",
  },
  demo: { label: "Demo data", intelligence: DEMO, targetText: "Thanh toán ngay" },
  worst: { label: "Worst case", intelligence: WORST, targetText: "Đặng Thị Ngọc Hân ".repeat(80) },
  one: {
    label: "One",
    intelligence: {
      ...BASE,
      productMeaning: "OK",
      agentContext: "**Translation guidance:** Use “OK”.",
      componentName: undefined,
      filePath: "a.ts",
      keyTags: ["a"],
      designUrl: undefined,
      maxLength: 1,
    },
    targetText: "OK",
  },
  freeText: {
    label: "Free text",
    intelligence: {
      ...WORST,
      agentContext:
        "Two places use this string. The first is the invitation banner, which shows once per visit until it is dismissed. The second is the members table, where it names the menu at the end of a row. Both read the same key, so one translation has to work in both. The banner has room for about forty characters; the table has none, and only screen readers get the text there.",
    },
    targetText: "",
  },
  empty: {
    label: "Empty",
    intelligence: {
      ...BASE,
      productMeaning: undefined,
      agentContext: undefined,
      componentName: undefined,
      filePath: undefined,
      keyTags: [],
      designUrl: undefined,
      maxLength: undefined,
    },
    targetText: "",
  },
} satisfies Record<
  string,
  { label: string; intelligence: ContentEditorSegmentIntelligence; targetText: string }
>;
type Dataset = keyof typeof DATASETS;

const EDITING = {
  isSaving: false,
  canEditSegment: () => true,
  onSetTags: fn().mockResolvedValue(undefined),
  onSetDesignUrl: fn().mockResolvedValue(undefined),
  onSetContext: fn().mockResolvedValue(undefined),
};

function readDataset(): Dataset {
  const value = new URLSearchParams(window.location.search).get("data");
  return value && value in DATASETS ? (value as Dataset) : "beforeAi";
}

function WorstCaseKeySection() {
  const [dataset, setDataset] = useState<Dataset>(readDataset);
  const { intelligence, targetText } = DATASETS[dataset];

  return (
    <>
      <ContentEditorKeyDetailsEditingContext.Provider value={EDITING}>
        <ContentEditorWorkspaceDetailsSections key={dataset} resetKey={dataset} standalone>
          <div className="w-77 max-w-full bg-background p-4 text-foreground">
            <ContentEditorDetailsKeySection
              segmentId={dataset}
              intelligence={intelligence}
              targetText={targetText}
              showMaxLengthEditor
              onSetMaxLength={fn()}
              showAgentContext
              showFindContextButton
              canLookupFreshContext
              canTriggerFindContext
              onFindContext={fn()}
              onRefreshContext={fn()}
            />
          </div>
        </ContentEditorWorkspaceDetailsSections>
      </ContentEditorKeyDetailsEditingContext.Provider>
      <div
        role="radiogroup"
        aria-label="Story data"
        className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 gap-0.5 rounded-full bg-[#e5e5e5] p-0.5 font-sans text-xs whitespace-nowrap shadow"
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
    </>
  );
}

/** Dev-only: flips the panel between demo text and the text that breaks it (`?data=`). */
const meta = {
  title: "CAT/Translation Intelligence/Key section worst case",
  component: WorstCaseKeySection,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof WorstCaseKeySection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DataToggle: Story = {
  play: async ({ canvas }) => {
    // Most people open a string before any search has run: its own context and limit come first.
    const headings = canvas.getAllByRole("heading").map((heading) => heading.textContent);
    await expect(headings).toEqual([
      "Context attached in the file",
      "Context found by AI",
      "Properties",
    ]);
    await expect(canvas.getByRole("button", { name: "Find context" })).toBeEnabled();
  },
};
