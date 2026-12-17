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
// @vitest-environment happy-dom

import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorQueueToolbarHost } from "@/components/content-editor/queue/content-editor-queue-toolbar-host";
import {
  contentEditorSegmentsFixture,
  createContentEditorWorkspaceState,
  mockValidateFormat,
} from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorWorkspaceContainer } from "./content-editor-workspace-container";
import { markContentEditorFirstRunSeen } from "./store/content-editor-guidance-store.fixture";
import type { ContentEditorLayoutPresetId } from "./views/content-editor-layout-presets";

// The multilingual table loads each cell's translation through this hook.
// The grid view builds a go-svc client for the Match % column; these tests render no AuthKit provider.
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: null, loading: false, accessToken: undefined }),
}));

vi.mock("@/components/content-editor/project-file/use-content-editor-segment-target", () => ({
  useContentEditorSegmentTarget: () => ({
    data: { text: "", isApproved: false },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  }),
}));

let viewportHeight = 900;

// Give the virtualized lists a viewport so their rows render.
vi.mock("@tanstack/react-virtual", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-virtual")>();
  return {
    ...actual,
    useVirtualizer: (options: Parameters<typeof actual.useVirtualizer>[0]) =>
      actual.useVirtualizer({
        ...options,
        observeElementRect: (_instance, callback) => {
          callback({ width: 1280, height: viewportHeight });
          return () => {};
        },
      }),
  };
});

const SEGMENT_KEYS = contentEditorSegmentsFixture
  .filter((segment) => ["seg-01", "seg-02", "seg-03"].includes(segment.id))
  .map((segment) => segment.key);

/** Layouts that list strings: the strings list beside the editor, the grid, and every language. */
const LIST_LAYOUTS = ["focus", "sidebars", "all-languages"] as const;

/** Focus tucks the strings list into the left rail; open it so its rows render. */
async function showStringsList(
  user: ReturnType<typeof userEvent.setup>,
  layoutPreset: ContentEditorLayoutPresetId,
) {
  if (layoutPreset === "focus") {
    await user.click(await screen.findByRole("tab", { name: "Strings" }));
  }
}

function renderWorkspace(
  props: Partial<Parameters<typeof ContentEditorWorkspaceContainer>[0]> = {},
) {
  return renderWithContentEditorProviders(
    <div style={{ height: "900px", width: "1280px" }}>
      <ContentEditorQueueToolbarHost />
      <ContentEditorWorkspaceContainer
        initialState={createContentEditorWorkspaceState({
          selectedSegmentId: "seg-02",
          segments: contentEditorSegmentsFixture.filter((segment) =>
            ["seg-01", "seg-02", "seg-03"].includes(segment.id),
          ),
        })}
        multilingual={{
          organizationSlug: "org",
          projectId: "proj",
          sourcePath: "app.json",
          sourceLocale: "en",
          targetLocales: ["vi", "ja"],
        }}
        services={{ validateFormat: mockValidateFormat }}
        {...props}
      />
    </div>,
  );
}

describe("ContentEditorWorkspaceContainer selection", () => {
  beforeEach(() => {
    viewportHeight = 900;
    localStorage.clear();
    localStorage.setItem("content-editor-queue:selection-mode:v1", "true");
    // The first-run card is a modal; these tests are about the workspace behind it.
    markContentEditorFirstRunSeen();
  });

  it.each(LIST_LAYOUTS)(
    "ticks strings one by one and with Select all loaded in the %s layout",
    async (layoutPreset) => {
      const user = userEvent.setup();
      renderWorkspace({ layoutPreset, review: { onBulkLock: vi.fn() } });
      await showStringsList(user, layoutPreset);

      const firstBox = await screen.findByRole("checkbox", { name: `Select ${SEGMENT_KEYS[0]}` });
      await user.click(firstBox);
      expect(firstBox).toBeChecked();

      const bar = screen.getByRole("toolbar", { name: /bulk/i });
      expect(within(bar).getByText("1 selected")).toBeInTheDocument();
      await user.click(within(bar).getByRole("button", { name: /Select all loaded/ }));

      for (const key of SEGMENT_KEYS) {
        expect(screen.getByRole("checkbox", { name: `Select ${key}` })).toBeChecked();
      }
      expect(within(bar).getByText("3 selected")).toBeInTheDocument();
    },
  );

  it.each(LIST_LAYOUTS)(
    "ticks loaded strings that are scrolled out of view in the %s layout",
    async (layoutPreset) => {
      const user = userEvent.setup();
      viewportHeight = 120;
      renderWorkspace({
        layoutPreset,
        initialState: createContentEditorWorkspaceState({ selectedSegmentId: "seg-01" }),
      });
      await showStringsList(user, layoutPreset);
      const drawn = (await screen.findAllByRole("checkbox", { name: /^Select / })).length;
      const selectAll = screen.getByRole("button", { name: /^Select all loaded \(\d+\)$/ });
      const loaded = Number(/\((\d+)\)/.exec(selectAll.textContent ?? "")?.[1]);
      expect(drawn).toBeLessThan(loaded);

      await user.click(selectAll);

      const bar = screen.getByRole("toolbar", { name: /bulk/i });
      expect(within(bar).getByText(`${loaded} selected`)).toBeInTheDocument();
    },
  );

  it.each(LIST_LAYOUTS)(
    "ticks and unticks a range with Shift-click in the %s layout",
    async (layoutPreset) => {
      const user = userEvent.setup();
      renderWorkspace({ layoutPreset, review: { onBulkLock: vi.fn() } });
      await showStringsList(user, layoutPreset);
      const box = (index: number) =>
        screen.getByRole("checkbox", { name: `Select ${SEGMENT_KEYS[index]}` });
      const shiftClick = async (element: HTMLElement) => {
        await user.keyboard("{Shift>}");
        await user.click(element);
        await user.keyboard("{/Shift}");
      };

      await user.click(await screen.findByRole("checkbox", { name: `Select ${SEGMENT_KEYS[0]}` }));
      await shiftClick(box(2));

      const bar = screen.getByRole("toolbar", { name: /bulk/i });
      expect(within(bar).getByText("3 selected")).toBeInTheDocument();
      expect(box(1)).toBeChecked();

      await shiftClick(box(1));
      expect(box(0)).toBeChecked();
      expect(box(1)).not.toBeChecked();
      expect(box(2)).not.toBeChecked();
      expect(within(bar).getByText("1 selected")).toBeInTheDocument();
    },
  );

  it("runs a Shift-click range in the order shown when skipped strings sort last", async () => {
    const user = userEvent.setup();
    renderWorkspace({
      initialState: createContentEditorWorkspaceState({
        selectedSegmentId: "seg-02",
        segments: contentEditorSegmentsFixture
          .filter((segment) => ["seg-01", "seg-02", "seg-03"].includes(segment.id))
          .map((segment) =>
            segment.id === "seg-01" ? { ...segment, status: "skipped" as const } : segment,
          ),
      }),
      queueSort: "untranslated_first",
      review: { onBulkLock: vi.fn() },
    });
    const box = (index: number) =>
      screen.getByRole("checkbox", { name: `Select ${SEGMENT_KEYS[index]}` });

    // Shown as seg-02, seg-03, seg-01: from seg-01 to seg-03 leaves seg-02 out.
    await user.click(await screen.findByRole("checkbox", { name: `Select ${SEGMENT_KEYS[0]}` }));
    await user.keyboard("{Shift>}");
    await user.click(box(2));
    await user.keyboard("{/Shift}");

    expect(box(0)).toBeChecked();
    expect(box(1)).not.toBeChecked();
    expect(box(2)).toBeChecked();
  });

  it("does not approve with Ctrl+Enter in Focus while a ticked string's box has focus", async () => {
    const user = userEvent.setup();
    const onApprove = vi.fn().mockResolvedValue("reviewed");
    renderWorkspace({ layoutPreset: "focus", review: { onApprove } });
    await showStringsList(user, "focus");

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Approve/i })).not.toBeDisabled(),
    );
    await user.click(await screen.findByRole("checkbox", { name: `Select ${SEGMENT_KEYS[2]}` }));
    await user.keyboard("{Control>}{Enter}{/Control}");

    expect(onApprove).not.toHaveBeenCalled();
  });
});
