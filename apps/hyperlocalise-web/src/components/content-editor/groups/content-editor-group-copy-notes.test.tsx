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
import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { CatGroupVariant } from "@/lib/go-svc/go-svc-cat-groups.types";

import { renderWithContentEditorProviders } from "../shared/content-editor-test-utils";
import { ContentEditorMergedRowContext } from "./content-editor-group-copy-notes";
import { ContentEditorGroupingProvider } from "./content-editor-grouping-context";

afterEach(cleanup);

const occurrence = (id: string, key: string, context?: string, maxLength?: number) => ({
  id,
  key,
  sourcePath: "locales/en.json",
  isLocked: false,
  ...(context ? { context } : {}),
  ...(maxLength ? { maxLength } : {}),
});

function setup(
  variants: CatGroupVariant[],
  options: { occurrenceCount?: number; view?: "grouped" | "individual" } = {},
) {
  const groupVariants = vi.fn().mockResolvedValue({ variants });
  const client = { cat: { groupVariants } } as unknown as GoSvcClient;
  renderWithContentEditorProviders(
    <ContentEditorGroupingProvider
      value={{
        view: options.view ?? "grouped",
        preference: null,
        changeView: vi.fn(),
        client,
        organizationSlug: "acme",
        projectId: "p1",
        sourcePath: "*",
        canEdit: true,
        saveVariant: vi.fn(),
      }}
    >
      <ContentEditorMergedRowContext
        segmentId="k1"
        occurrenceCount={options.occurrenceCount ?? 3}
        locale="fr"
        note={<p>Representative note</p>}
      />
    </ContentEditorGroupingProvider>,
  );
  return { groupVariants };
}

describe("ContentEditorMergedRowContext", () => {
  it("lists each distinct note once with its copies' keys and limits", async () => {
    setup([
      {
        text: "",
        isApproved: false,
        occurrences: [
          occurrence("k1", "header.cta", "Header button", 12),
          occurrence("k2", "footer.cta", "Footer link"),
          occurrence("k3", "nav.cta", "Header button"),
        ],
      },
    ]);

    expect(await screen.findByText(/have different context notes/)).toBeTruthy();
    expect(screen.queryByText("Representative note")).toBeNull();
    expect(screen.getAllByText("Header button")).toHaveLength(1);
    expect(screen.getByText("Footer link")).toBeTruthy();
    const list = screen.getByRole("list", { name: "Copies of this string" });
    expect(within(list).getByText("header.cta")).toBeTruthy();
    expect(within(list).getByText("nav.cta")).toBeTruthy();
    expect(within(list).getByText("12 chars max")).toBeTruthy();
  });

  it("keeps the row's note and lists the copies when they share it", async () => {
    setup([
      {
        text: "Commencer",
        isApproved: false,
        occurrences: [occurrence("k1", "a", "Same"), occurrence("k2", "b", "Same")],
      },
    ]);

    expect(await screen.findByText("Used by 2 copies")).toBeTruthy();
    expect(screen.getByText("Representative note")).toBeTruthy();
    expect(screen.queryByText("Same")).toBeNull();
    expect(screen.queryByText(/have different context notes/)).toBeNull();
  });

  it("shows a copy without a note as such", async () => {
    setup([
      {
        text: "",
        isApproved: false,
        occurrences: [occurrence("k1", "a", "Header"), occurrence("k2", "b")],
      },
    ]);

    expect(await screen.findByText("No context note")).toBeTruthy();
  });

  it("leaves rows that are not merged alone", () => {
    const { groupVariants } = setup([], { occurrenceCount: 1 });
    expect(screen.getByText("Representative note")).toBeTruthy();
    expect(groupVariants).not.toHaveBeenCalled();
  });

  it("leaves the individual view alone", () => {
    const { groupVariants } = setup([], { view: "individual" });
    expect(screen.getByText("Representative note")).toBeTruthy();
    expect(groupVariants).not.toHaveBeenCalled();
  });
});
