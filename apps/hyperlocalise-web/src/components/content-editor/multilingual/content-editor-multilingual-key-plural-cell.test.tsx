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
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { contentEditorSegmentsFixture } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";

import { keyPluralFormsForLocale } from "./content-editor-multilingual-key-plural-cell";
import {
  ContentEditorMultilingualTable,
  type ContentEditorMultilingualConfig,
} from "./content-editor-multilingual-table";

const { texts } = vi.hoisted(() => ({ texts: new Map<string, string>() }));
vi.mock("@/components/content-editor/project-file/use-content-editor-segment-target", () => {
  const data = (input: { targetLocale: string; externalStringId: string }) => ({
    text: texts.get(`${input.targetLocale}:${input.externalStringId}`) ?? "",
    isApproved: false,
    status: "draft" as const,
  });
  return {
    useContentEditorSegmentTarget: (input: { targetLocale: string; externalStringId: string }) => ({
      data: data(input),
      isPending: false,
      isError: false,
      refetch: vi.fn(),
    }),
    useContentEditorSegmentTargetQueryOptionsFactory:
      () => (input: { targetLocale: string; externalStringId: string }) => ({
        queryKey: ["target", input.targetLocale, input.externalStringId],
        queryFn: async () => data(input),
      }),
  };
});
vi.mock("@tanstack/react-virtual", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-virtual")>();
  return {
    ...actual,
    useVirtualizer: (options: Parameters<typeof actual.useVirtualizer>[0]) =>
      actual.useVirtualizer({
        ...options,
        observeElementRect: (_instance, callback) => {
          callback({ width: 1600, height: 600 });
          return () => {};
        },
      }),
  };
});

const saveTranslation = vi.fn().mockResolvedValue(undefined);
const config: ContentEditorMultilingualConfig = {
  onSaveTranslation: saveTranslation,
  organizationSlug: "acme",
  projectId: "p1",
  sourcePath: "res/values/strings.xml",
  sourceLocale: "en",
  targetLocales: ["pl-PL", "de-DE"],
};

function form(category: string, sourceText: string): ContentEditorSegment {
  return {
    ...contentEditorSegmentsFixture[0]!,
    id: `files-${category}`,
    key: `files.${category}`,
    sourceText,
    sourcePath: "res/values/strings.xml",
    targetLocale: "pl-PL",
    pluralBase: "files",
    pluralCategory: category,
    isLocked: false,
    outsideTask: false,
  };
}

const forms = [
  form("one", "%d file"),
  form("few", "%d files"),
  form("many", "%d files"),
  form("other", "%d files"),
];

beforeEach(() => {
  saveTranslation.mockClear();
  texts.clear();
  texts.set("pl-PL:files-one", "%d plik");
  texts.set("de-DE:files-one", "%d Datei");
  texts.set("de-DE:files-other", "%d Dateien");
});
afterEach(cleanup);

describe("keyPluralFormsForLocale", () => {
  it("keeps the source file's forms and the forms the language uses", () => {
    const ids = (locale: string) =>
      keyPluralFormsForLocale(forms, locale, "en").map((entry) => entry.pluralCategory);
    expect(ids("pl-PL")).toEqual(["one", "few", "many", "other"]);
    // German never selects few or many; Japanese still has the file's one form.
    expect(ids("de-DE")).toEqual(["one", "other"]);
    expect(ids("ja-JP")).toEqual(["one", "other"]);
  });
});

describe("All languages with an Android plural", () => {
  it("shows the forms in one row and saves each form it changes", async () => {
    renderWithContentEditorProviders(
      <ContentEditorMultilingualTable
        config={config}
        segments={[...forms]}
        selectedSegmentId="files-one"
      />,
    );
    expect(screen.getAllByText("files")).not.toHaveLength(0);
    const german = await screen.findByRole("button", { name: "Edit files in German (Germany)" });
    expect(german).toHaveTextContent("%d Datei");
    expect(german).not.toHaveTextContent("few");

    fireEvent.click(await screen.findByRole("button", { name: "Edit files in Polish (Poland)" }));
    const few = await screen.findByRole("textbox", { name: "Translation for the few form" });
    expect(screen.getByRole("textbox", { name: "Translation for the one form" })).toHaveValue(
      "%d plik",
    );
    fireEvent.change(few, { target: { value: "%d pliki" } });
    fireEvent.keyDown(few, { key: "Enter" });

    await waitFor(() => expect(saveTranslation).toHaveBeenCalledTimes(1));
    expect(saveTranslation).toHaveBeenCalledWith(
      expect.objectContaining({ id: "files-few" }),
      "pl-PL",
      "%d pliki",
    );
  });
});
