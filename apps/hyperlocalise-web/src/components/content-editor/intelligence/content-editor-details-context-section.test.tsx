/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
// @vitest-environment happy-dom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorGroupingProvider } from "@/components/content-editor/groups/content-editor-grouping-context";
import { contentEditorIntelligenceFixture } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { CatGroupVariant } from "@/lib/go-svc/go-svc-cat-groups.types";

import { ContentEditorDetailsSectionsProvider } from "./content-editor-details-sections";
import {
  ContentEditorDetailsContextSection,
  ContentEditorDetailsKeySection,
} from "./content-editor-details-section-views";
import { ContentEditorKeyDetailsEditingContext } from "./content-editor-key-details";

afterEach(cleanup);

const variants: CatGroupVariant[] = [
  {
    text: "",
    isApproved: false,
    occurrences: [
      {
        id: "k1",
        key: "header.cta",
        sourcePath: "a.json",
        isLocked: false,
        context: "Header button",
        maxLength: 12,
      },
      {
        id: "k2",
        key: "footer.cta",
        sourcePath: "a.json",
        isLocked: false,
        context: "Footer link",
      },
    ],
  },
];

function renderSection(props: { occurrenceCount?: number; grouped?: boolean }) {
  const groupVariants = vi.fn().mockResolvedValue({ variants });
  const client = { cat: { groupVariants } } as unknown as GoSvcClient;
  const section = (
    <ContentEditorDetailsSectionsProvider resetKey="k1" standalone>
      <ContentEditorDetailsContextSection
        intelligence={{ ...contentEditorIntelligenceFixture, productMeaning: "Header button" }}
        segmentId="k1"
        occurrenceCount={props.occurrenceCount}
        targetLocale="fr"
      />
    </ContentEditorDetailsSectionsProvider>
  );
  renderWithContentEditorProviders(
    props.grouped === false ? (
      section
    ) : (
      <ContentEditorGroupingProvider
        value={{
          view: "grouped",
          preference: null,
          changeView: vi.fn(),
          client,
          organizationSlug: "acme",
          projectId: "p1",
          sourcePath: "a.json",
          canEdit: true,
          saveVariant: vi.fn(),
        }}
      >
        {section}
      </ContentEditorGroupingProvider>
    ),
  );
  return { groupVariants };
}

describe("ContentEditorDetailsContextSection", () => {
  it("shows every copy's note, key and limit on a merged row", async () => {
    renderSection({ occurrenceCount: 2 });

    expect(await screen.findByText("Footer link")).toBeInTheDocument();
    expect(screen.getAllByText("Header button")).toHaveLength(1);
    expect(screen.getByText("header.cta")).toBeInTheDocument();
    expect(screen.getByText("footer.cta")).toBeInTheDocument();
    expect(screen.getByText("12 chars max")).toBeInTheDocument();
  });

  it("shows only the row's note on a string that is not merged", () => {
    const { groupVariants } = renderSection({});
    expect(screen.getByText("Header button")).toBeInTheDocument();
    expect(groupVariants).not.toHaveBeenCalled();
  });

  it("shows only the row's note where there is no grouping", () => {
    renderSection({ occurrenceCount: 2, grouped: false });
    expect(screen.getByText("Header button")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Copies of this string" })).toBeNull();
  });
});

describe("ContentEditorDetailsKeySection", () => {
  it("combines tags, design link, file context, and code context in one section", () => {
    renderWithContentEditorProviders(
      <ContentEditorKeyDetailsEditingContext.Provider
        value={{
          isSaving: false,
          canEditSegment: () => true,
          onSetTags: vi.fn().mockResolvedValue(undefined),
          onSetDesignUrl: vi.fn().mockResolvedValue(undefined),
        }}
      >
        <ContentEditorDetailsSectionsProvider resetKey="k1" standalone>
          <ContentEditorDetailsKeySection
            segmentId="k1"
            intelligence={{
              ...contentEditorIntelligenceFixture,
              productMeaning: "Primary checkout CTA",
              agentContext: "Rendered inside CheckoutFooter",
            }}
            showAgentContext
            showFindContextButton
            canTriggerFindContext
            onFindContext={vi.fn()}
            onRefreshContext={vi.fn()}
          />
        </ContentEditorDetailsSectionsProvider>
      </ContentEditorKeyDetailsEditingContext.Provider>,
    );

    expect(screen.getByRole("button", { name: "Add tag" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add design link" })).toBeInTheDocument();
    expect(screen.getByText("Primary checkout CTA")).toBeInTheDocument();
    expect(screen.getByText("Rendered inside CheckoutFooter")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh context" })).toBeInTheDocument();
  });
});
