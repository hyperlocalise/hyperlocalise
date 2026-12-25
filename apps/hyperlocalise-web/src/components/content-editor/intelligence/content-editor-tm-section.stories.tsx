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
import { useState } from "react";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { ContentEditorWorkspaceDetailsSections } from "@/components/content-editor/intelligence/content-editor-workspace-details-sections";
import { contentEditorIntelligenceFixture } from "@/components/content-editor/shared/content-editor.fixture";
import type { ContentEditorTranslationMemoryMatch } from "@/packages/strings/describing-strings/string-types";

import { ContentEditorDetailsTmSection } from "./content-editor-details-section-views";

const SEGMENTS_URL = "*/files/detail/cat/tm-segments*";
const EDITED = "Thẻ bảng điều khiển cho biết còn bao nhiêu bản dịch cần duyệt.";

const matches: ContentEditorTranslationMemoryMatch[] =
  contentEditorIntelligenceFixture.translationMemoryMatches!.map((match, index) => ({
    ...match,
    canEdit: true,
    canDelete: true,
    segmentRef: {
      kind: "external",
      providerKind: "crowdin",
      resourceId: "memory",
      externalResourceId: "1",
      externalSegmentId: String(index),
    },
  }));

type HarnessProps = {
  /** What the server finds once the entry has changed. */
  after: ContentEditorTranslationMemoryMatch[];
  before?: ContentEditorTranslationMemoryMatch[];
};

/** Loads the matches again after a change, as the editor does. */
function TmSectionHarness({ before = matches, after }: HarnessProps) {
  const [state, setState] = useState<"before" | "loading" | "after">("before");
  return (
    <ContentEditorDetailsTmSection
      segmentId="key-1"
      organizationSlug="acme"
      projectId="project"
      sourceLocale="en"
      targetLocale="vi"
      sourceText="Dashboard card showing how many translations need review."
      intelligence={{
        ...contentEditorIntelligenceFixture,
        translationMemoryMatches: state === "after" ? after : before,
      }}
      isConcordanceLoading={state === "loading"}
      onUseTmMatch={() => {}}
      onTmSegmentMutated={() => {
        setState("loading");
        window.setTimeout(() => setState("after"), 300);
      }}
    />
  );
}

const meta = {
  title: "CAT/Translation Intelligence/TM section",
  component: TmSectionHarness,
  parameters: {
    msw: {
      handlers: [
        http.get(SEGMENTS_URL, () =>
          HttpResponse.json({
            tmSegment: {
              source: { id: "en", locale: "en", text: matches[0]!.sourceText, isSource: true },
              records: [{ id: "vi", locale: "vi", text: matches[0]!.targetText, isSource: false }],
            },
          }),
        ),
        http.patch(SEGMENTS_URL, () => HttpResponse.json({ ok: true })),
        http.delete(SEGMENTS_URL, () => HttpResponse.json({ ok: true })),
      ],
    },
  },
  decorators: [
    (Story) => (
      <ContentEditorWorkspaceDetailsSections resetKey="key-1" standalone>
        <div className="w-77 bg-canvas p-4 text-foreground">
          <Story />
        </div>
      </ContentEditorWorkspaceDetailsSections>
    ),
  ],
  args: { after: [{ ...matches[0]!, targetText: EDITED }, ...matches.slice(1)] },
} satisfies Meta<typeof TmSectionHarness>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openEntry(canvas: ReturnType<typeof within>) {
  await userEvent.click(canvas.getAllByRole("button", { name: "Edit TM segment" })[0]!);
  const dialog = within(await screen.findByRole("dialog"));
  await dialog.findByDisplayValue(matches[0]!.targetText);
  return dialog;
}

/** A changed entry says "Saved" once the new text is in the list. */
export const Saved: Story = {
  play: async ({ canvas }) => {
    const dialog = await openEntry(canvas);
    const text = dialog.getByDisplayValue(matches[0]!.targetText);
    await userEvent.clear(text);
    await userEvent.type(text, EDITED);
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    const mark = await canvas.findByText("Saved", { selector: "[data-slot=done-mark]" });
    await expect(canvas.getByText(EDITED)).toBeInTheDocument();
    await waitFor(() => expect(mark).toBeVisible());
  },
};

/** The only match stays for a moment to say that it was deleted, though the list is empty. */
export const Deleted: Story = {
  args: { before: matches.slice(0, 1), after: [] },
  play: async ({ canvas }) => {
    const dialog = await openEntry(canvas);
    await userEvent.click(dialog.getByRole("button", { name: /Delete/ }));
    const question = within(await screen.findByRole("alertdialog"));
    await userEvent.click(question.getByRole("button", { name: /Delete/ }));
    const mark = await canvas.findByText("Deleted", { selector: "[data-slot=done-mark]" });
    await waitFor(() => expect(mark).toBeVisible());
    await expect(canvas.queryByRole("button", { name: "Edit TM segment" })).not.toBeInTheDocument();
  },
};
