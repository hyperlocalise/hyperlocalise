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
import { act } from "react";
import { fireEvent, screen, waitFor, cleanup } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import { contentEditorSegmentsFixture } from "@/components/content-editor/shared/content-editor.fixture";
import { ContentEditorQueueStore } from "@/components/content-editor/workspace/store/content-editor-queue-store";
import type { ContentEditorMultilingualConfig } from "./content-editor-multilingual-config";
import { ContentEditorWorkspaceMultilingualTable } from "./content-editor-workspace-multilingual-table";

const { targetQuery, retry } = vi.hoisted(() => ({ targetQuery: vi.fn(), retry: vi.fn() }));
vi.mock("@/components/content-editor/project-file/use-content-editor-segment-target", () => ({
  useContentEditorSegmentTarget: targetQuery,
}));
// Supply viewport geometry, retaining the real virtualizer's range calculations.
vi.mock("@tanstack/react-virtual", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-virtual")>();
  return {
    ...actual,
    useVirtualizer: (options: Parameters<typeof actual.useVirtualizer>[0]) =>
      actual.useVirtualizer({
        ...options,
        observeElementRect: (_instance, callback) => {
          callback({ width: 960, height: 320 });
          return () => {};
        },
      }),
  };
});

vi.mock("@/packages/content-editor/writing-translations/translation-field", () => ({
  ContentEditorTargetEditor: ({
    value,
    onChange,
    ariaLabel,
  }: {
    value: string;
    onChange: (text: string) => void;
    ariaLabel: string;
  }) => (
    <textarea
      aria-label={ariaLabel}
      value={value}
      autoFocus
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

const saveTranslation = vi.fn().mockResolvedValue(undefined);
const config: ContentEditorMultilingualConfig = {
  onSaveTranslation: saveTranslation,
  organizationSlug: "acme",
  projectId: "p1",
  sourcePath: "en.json",
  sourceLocale: "en",
  targetLocales: ["fr", "de", "ja", "ar", "vi", "es", "it", "ko"],
};
const segments = Array.from({ length: 10_000 }, (_, index) => ({
  ...contentEditorSegmentsFixture[0],
  id: `key-${index}`,
  key: `message.${index}`,
  index: index + 1,
  sourceText: `Source ${index}`,
}));
function renderTable(
  overrides: Partial<React.ComponentProps<typeof ContentEditorWorkspaceMultilingualTable>> = {},
) {
  const onOpenTranslation = vi.fn();
  const result = renderWithContentEditorProviders(
    <ContentEditorWorkspaceMultilingualTable
      config={config}
      segments={segments}
      selectedSegmentId="key-0"
      onOpenTranslation={onOpenTranslation}
      {...overrides}
    />,
  );
  return { ...result, onOpenTranslation };
}

beforeEach(() => {
  saveTranslation.mockClear();
  targetQuery.mockReset();
  retry.mockReset();
  targetQuery.mockImplementation((input) => ({
    data: { text: `${input.targetLocale}:${input.externalStringId}`, isApproved: false },
    isPending: false,
    isError: false,
    refetch: retry,
  }));
});
afterEach(cleanup);

describe("multilingual table", () => {
  it("shows no tick boxes outside Select mode", async () => {
    renderTable({ onToggleSegmentChecked: vi.fn() });
    await screen.findByRole("button", { name: /^Edit message\.0 in French/ });
    expect(screen.queryByRole("checkbox", { name: "Select message.0" })).not.toBeInTheDocument();
  });

  it("ticks a whole string in Select mode without editing a cell", async () => {
    const store = new ContentEditorQueueStore();
    renderTable({
      showSelection: true,
      checkedSegmentIds: store.checkedSegmentIds,
      onToggleSegmentChecked: (segmentId, checked) => store.toggleChecked(segmentId, checked),
    });
    const checkbox = await screen.findByRole("checkbox", { name: "Select message.1" });

    fireEvent.click(checkbox);

    expect(store.checkedSegmentIds.has("key-1")).toBe(true);
    expect(checkbox).toBeChecked();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();

    fireEvent.click(checkbox);

    expect(store.checkedSegmentIds.has("key-1")).toBe(false);
    expect(checkbox).not.toBeChecked();
  });

  it("cancels edits and does not save composing Enter or Shift+Enter", async () => {
    renderTable();
    fireEvent.click(await screen.findByRole("button", { name: /^Edit message\.0 in French/ }));
    const editor = await screen.findByRole("textbox", { name: "Edit message.0 in French" });
    fireEvent.change(editor, { target: { value: "draft" } });
    fireEvent.keyDown(editor, { key: "Enter", isComposing: true });
    fireEvent.keyDown(editor, { key: "Enter", shiftKey: true });
    expect(saveTranslation).not.toHaveBeenCalled();
    fireEvent.keyDown(editor, { key: "Escape" });
    expect(saveTranslation).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /^Edit message\.0 in French/ })).toHaveTextContent(
      "fr:key-0",
    );
  });

  it("moves between languages with Tab and saves on blur", async () => {
    renderTable();
    fireEvent.click(await screen.findByRole("button", { name: /^Edit message\.0 in French/ }));
    const editor = await screen.findByRole("textbox", { name: "Edit message.0 in French" });
    fireEvent.change(editor, { target: { value: "Bonjour" } });
    fireEvent.keyDown(editor, { key: "Tab" });
    const german = await screen.findByRole("textbox", { name: "Edit message.0 in German" });
    fireEvent.change(german, { target: { value: "Hallo" } });
    fireEvent.blur(german);
    await waitFor(() => expect(saveTranslation).toHaveBeenCalledWith(segments[0], "de", "Hallo"));
  });

  it("leaves Tab and Escape to an open list of words, and Enter once a word is picked", async () => {
    renderTable();
    fireEvent.click(await screen.findByRole("button", { name: /^Edit message\.0 in French/ }));
    const editor = await screen.findByRole("textbox", { name: "Edit message.0 in French" });
    editor.dataset.wordCompletion = "picked";
    for (const key of ["Tab", "Escape", "Enter"]) fireEvent.keyDown(editor, { key });
    expect(editor).toBeInTheDocument();

    editor.dataset.wordCompletion = "open";
    fireEvent.keyDown(editor, { key: "Enter" });
    expect(editor).not.toBeInTheDocument();
  });

  it("opens locked cells in the detailed view instead of editing them", async () => {
    const { onOpenTranslation } = renderTable({
      segments: [{ ...segments[0], targetLocale: "fr", isLocked: true }],
    });
    const locked = await screen.findByRole("button", { name: /^Edit message\.0 in French/ });
    expect(locked).toBeEnabled();
    fireEvent.click(locked);
    expect(onOpenTranslation).toHaveBeenCalledWith(expect.objectContaining({ id: "key-0" }), "fr");
    expect(
      screen.queryByRole("textbox", { name: "Edit message.0 in French" }),
    ).not.toBeInTheDocument();
  });

  it("still edits the other languages of a string locked in one language", async () => {
    renderTable({ segments: [{ ...segments[0], targetLocale: "fr", isLocked: true }] });
    fireEvent.click(await screen.findByRole("button", { name: /^Edit message\.0 in German/ }));
    const german = await screen.findByRole("textbox", { name: "Edit message.0 in German" });
    fireEvent.change(german, { target: { value: "Hallo" } });
    fireEvent.blur(german);
    await waitFor(() =>
      expect(saveTranslation).toHaveBeenCalledWith(
        expect.objectContaining({ id: "key-0" }),
        "de",
        "Hallo",
      ),
    );
  });

  it("opens read-only cells in the detailed view instead of editing them", async () => {
    const { onOpenTranslation } = renderTable({
      config: { ...config, canEdit: false },
      segments: segments.slice(0, 1),
    });
    fireEvent.click(await screen.findByRole("button", { name: /^Edit message\.0 in French/ }));
    expect(onOpenTranslation).toHaveBeenCalledWith(segments[0], "fr");
    expect(
      screen.queryByRole("textbox", { name: "Edit message.0 in French" }),
    ).not.toBeInTheDocument();
  });

  it("bounds mounted rows, columns, and translation subscriptions for 10,000 keys", async () => {
    renderTable();
    await waitFor(() => expect(screen.getAllByRole("row").length).toBeGreaterThan(2));
    expect(screen.getAllByRole("row").length).toBeLessThan(20);
    expect(screen.getAllByRole("columnheader").length).toBeLessThan(
      config.targetLocales.length + 2,
    );
    expect(screen.getByRole("table")).toHaveAttribute("aria-rowcount", "10001");
    const identities = new Set(
      targetQuery.mock.calls.map(([input]) => `${input.targetLocale}:${input.externalStringId}`),
    );
    expect(identities.size).toBeLessThan(60);
    expect(screen.queryByText("message.9999")).not.toBeInTheDocument();
    expect(targetQuery.mock.calls.every(([input]) => input.priority === false)).toBe(true);
  });

  it("edits inline, saves the clicked language, and moves down without opening another view", async () => {
    const { onOpenTranslation } = renderTable({
      config: {
        ...config,
        identities: new Map([
          [
            "key-0",
            { sourcePath: "nested/en.json", externalResourceId: "file-2", resourceType: "file" },
          ],
        ]),
      },
    });
    fireEvent.click(await screen.findByRole("button", { name: /^Edit message\.0 in French/ }));
    expect(onOpenTranslation).not.toHaveBeenCalled();
    const editor = await screen.findByRole("textbox", { name: "Edit message.0 in French" });
    fireEvent.change(editor, { target: { value: "Bonjour" } });
    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(saveTranslation).toHaveBeenCalledWith(segments[0], "fr", "Bonjour"));
    expect(
      await screen.findByRole("textbox", { name: "Edit message.1 in French" }),
    ).toBeInTheDocument();
    expect(targetQuery).toHaveBeenCalledWith(
      expect.objectContaining({
        externalStringId: "key-0",
        sourcePath: "nested/en.json",
        externalResourceId: "file-2",
        targetLocale: "fr",
      }),
    );
  });

  it("tells the page which string and language a cell opened", async () => {
    const onSelectCell = vi.fn();
    renderTable({ onSelectCell });
    fireEvent.click(await screen.findByRole("button", { name: /^Edit message\.1 in French/ }));
    await waitFor(() =>
      expect(onSelectCell).toHaveBeenCalledWith(
        segments[1],
        "fr",
        expect.objectContaining({ text: "fr:key-1" }),
      ),
    );
  });

  it("loads new language columns on horizontal scroll without mounting the whole file", async () => {
    renderTable();
    const scroller = screen.getByRole("region", { name: "Multilingual translations" });
    await act(async () => {
      scroller.scrollLeft = 1900;
      fireEvent.scroll(scroller);
    });
    await waitFor(() =>
      expect(targetQuery).toHaveBeenCalledWith(expect.objectContaining({ targetLocale: "it" })),
    );
    expect(screen.getAllByRole("row").length).toBeLessThan(20);
    expect(screen.getByRole("columnheader", { name: "Key" })).toBeInTheDocument();
  });

  it("distinguishes missing translations from failures and allows retry", async () => {
    targetQuery.mockImplementation((input) => ({
      data: input.targetLocale === "fr" ? null : undefined,
      isPending: false,
      isError: input.targetLocale !== "fr",
      refetch: retry,
    }));
    renderTable({ segments: segments.slice(0, 1) });
    expect(await screen.findByText("Not translated")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Try again" })[0]);
    expect(retry).toHaveBeenCalledOnce();
  });

  it("requests the next page once when the visible range reaches the end", async () => {
    const onLoadMore = vi.fn();
    renderTable({ segments: segments.slice(0, 5), hasMore: true, onLoadMore });
    await waitFor(() => expect(onLoadMore).toHaveBeenCalledOnce());
  });

  it("keeps requesting pages while the end of the list is still in view", async () => {
    const onLoadMore = vi.fn();
    const { rerender } = renderTable({ segments: segments.slice(0, 5), hasMore: true, onLoadMore });
    await waitFor(() => expect(onLoadMore).toHaveBeenCalledOnce());

    rerender(
      <ContentEditorWorkspaceMultilingualTable
        config={config}
        segments={segments.slice(0, 8)}
        selectedSegmentId="key-0"
        hasMore
        onLoadMore={onLoadMore}
      />,
    );

    await waitFor(() => expect(onLoadMore).toHaveBeenCalledTimes(2));
  });

  it("does not request translations while the queue is pending", async () => {
    renderTable({ isLoading: true });
    await waitFor(() => expect(targetQuery).toHaveBeenCalled());
    expect(targetQuery.mock.calls.every(([input]) => input.enabled === false)).toBe(true);
    expect(
      screen.queryByRole("button", { name: /^Edit message\.0 in French/ }),
    ).not.toBeInTheDocument();
  });

  it("marks each cell with its translation status", async () => {
    targetQuery.mockImplementation((input) => ({
      data:
        input.targetLocale === "fr"
          ? { text: "Bonjour", isApproved: true }
          : input.targetLocale === "de"
            ? { text: "Hallo", isApproved: false, status: "needs_review" }
            : null,
      isPending: false,
      isError: false,
      refetch: retry,
    }));
    renderTable({ segments: segments.slice(0, 1) });
    expect(
      await screen.findByRole("button", { name: /^Edit message\.0 in French/ }),
    ).toHaveAttribute("data-status", "approved");
    expect(screen.getByRole("button", { name: /^Edit message\.0 in German/ })).toHaveAttribute(
      "data-status",
      "needs_review",
    );
    expect(screen.getByRole("button", { name: /^Edit message\.0 in Japanese/ })).toHaveAttribute(
      "data-status",
      "missing",
    );
  });

  it("dims cells that do not match the highlight", async () => {
    targetQuery.mockImplementation((input) => ({
      data: input.targetLocale === "fr" ? null : { text: "Text", isApproved: false },
      isPending: false,
      isError: false,
      refetch: retry,
    }));
    renderTable({ segments: segments.slice(0, 1) });
    const french = await screen.findByRole("button", { name: /^Edit message\.0 in French/ });
    const german = screen.getByRole("button", { name: /^Edit message\.0 in German/ });
    expect(german).not.toHaveClass("opacity-35");

    fireEvent.click(screen.getByRole("button", { name: "Missing" }));

    expect(screen.getByRole("button", { name: "Missing" })).toHaveAttribute("aria-pressed", "true");
    expect(french).not.toHaveClass("opacity-35");
    expect(german).toHaveClass("opacity-35");
  });

  it("switches to compact rows", async () => {
    renderTable({ segments: segments.slice(0, 1) });
    await screen.findByRole("button", { name: /^Edit message\.0 in French/ });
    const row = screen.getAllByRole("row")[1];
    expect(row).toHaveStyle({ height: "48px" });

    fireEvent.click(screen.getByRole("button", { name: "Compact rows" }));

    await waitFor(() => expect(screen.getAllByRole("row")[1]).toHaveStyle({ height: "36px" }));
  });

  it("shows project progress in the language headers", async () => {
    renderTable({
      segments: segments.slice(0, 1),
      config: {
        ...config,
        localeProgress: new Map([["fr", { translated: 80, approved: 50 }]]),
      },
    });
    expect(
      await screen.findByRole("meter", {
        name: "80% translated, 50% approved across the project",
      }),
    ).toHaveAttribute("aria-valuenow", "80");
  });
});
