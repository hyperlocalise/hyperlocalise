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
import { ContentEditorWorkspaceDetailsSections } from "@/components/content-editor/intelligence/content-editor-workspace-details-sections";
import type { ComponentProps } from "react";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorGroupingProvider } from "@/components/content-editor/groups/content-editor-grouping-context";
import { contentEditorIntelligenceFixture } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { CatGroupVariant } from "@/lib/go-svc/go-svc-cat-groups.types";

import { ContentEditorDetailsKeySection } from "./content-editor-details-section-views";
import { ContentEditorKeyDetailsEditingContext } from "@/packages/content-editor/describing-keys/key-details";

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
    <ContentEditorWorkspaceDetailsSections resetKey="k1" standalone>
      <ContentEditorDetailsKeySection
        intelligence={{ ...contentEditorIntelligenceFixture, productMeaning: "Header button" }}
        segmentId="k1"
        occurrenceCount={props.occurrenceCount}
        targetLocale="fr"
      />
    </ContentEditorWorkspaceDetailsSections>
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

describe("ContentEditorDetailsKeySection file context", () => {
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
        <ContentEditorWorkspaceDetailsSections resetKey="k1" standalone>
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
        </ContentEditorWorkspaceDetailsSections>
      </ContentEditorKeyDetailsEditingContext.Provider>,
    );

    expect(screen.getByRole("button", { name: "Add tag" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add design link" })).toBeInTheDocument();
    expect(screen.getByText("Primary checkout CTA")).toBeInTheDocument();
    expect(screen.getByText("Rendered inside CheckoutFooter")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh context" })).toBeInTheDocument();
  });

  function renderAgentContext(
    props: Partial<ComponentProps<typeof ContentEditorDetailsKeySection>>,
    agentContext?: string | null,
  ) {
    const onFindContext = vi.fn();
    const section = (next: typeof props) => (
      <ContentEditorWorkspaceDetailsSections resetKey="k1" standalone>
        <ContentEditorDetailsKeySection
          segmentId="k1"
          intelligence={{
            ...contentEditorIntelligenceFixture,
            agentContext,
            intent: undefined,
            locationBreadcrumb: undefined,
            componentName: undefined,
            filePath: undefined,
          }}
          showAgentContext
          showFindContextButton
          canTriggerFindContext
          onFindContext={onFindContext}
          {...next}
        />
      </ContentEditorWorkspaceDetailsSections>
    );
    const { rerender } = renderWithContentEditorProviders(section(props));
    return { onFindContext, update: (next: typeof props) => rerender(section(next)) };
  }

  it("says a failed search failed, and why, instead of that nothing was found", async () => {
    const { onFindContext } = renderAgentContext({ contextLookupError: "Repository is gone" });

    expect(screen.getByText("Search failed")).toBeInTheDocument();
    expect(screen.getByText("Repository is gone")).toBeInTheDocument();
    expect(screen.queryByText("No context found")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onFindContext).toHaveBeenCalled();
  });

  it("tells an empty answer from a search that has not run", () => {
    renderAgentContext({}, null);
    expect(screen.getByText("No context found")).toBeInTheDocument();
    cleanup();
    renderAgentContext({});
    expect(screen.getByText("Not searched yet")).toBeInTheDocument();
  });

  it("does not take the string's own file and key for an answer", () => {
    renderAgentContext({
      intelligence: {
        ...contentEditorIntelligenceFixture,
        agentContext: undefined,
        locationBreadcrumb: "cart.title",
        componentName: "json",
        filePath: "locales/en-US.json",
      },
    });
    expect(screen.getByText("Not searched yet")).toBeInTheDocument();
  });

  it("keeps the last answer readable while it searches again", () => {
    renderAgentContext({ isLookingUpContext: true }, "Rendered inside CheckoutFooter");

    expect(screen.getByRole("progressbar", { name: "Searching the repository" })).toBeVisible();
    expect(screen.getByText("Rendered inside CheckoutFooter")).toBeInTheDocument();
  });

  it("keeps keyboard focus in the section when the button gives way to the progress", async () => {
    const { update } = renderAgentContext({});
    await userEvent.click(screen.getByRole("button", { name: /Find context/ }));
    update({ isLookingUpContext: true, canTriggerFindContext: false });

    expect(screen.queryByRole("button", { name: /Find context/ })).toBeNull();
    expect(document.activeElement).toContainElement(
      screen.getByRole("region", { name: "Context found by AI" }),
    );
    expect(document.body).not.toHaveFocus();
  });
});
