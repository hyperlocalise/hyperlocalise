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
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import {
  keyPluralFormsForLocale,
  withOtherLocalePluralForms,
} from "./content-editor-multilingual-key-plural-cell";
import {
  ContentEditorMultilingualTable,
  type ContentEditorMultilingualConfig,
} from "./content-editor-multilingual-table";

const { texts, failing } = vi.hoisted(() => ({
  texts: new Map<string, string>(),
  failing: new Set<string>(),
}));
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
        retry: false,
        queryFn: async () => {
          if (failing.has(`${input.targetLocale}:${input.externalStringId}`)) {
            throw new Error("read failed");
          }
          return data(input);
        },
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
  failing.clear();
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

describe("withOtherLocalePluralForms", () => {
  it("adds the forms only other languages use, in CLDR order, from the other form", () => {
    const other = {
      ...form("other", "%d files"),
      otherLocalePluralForms: [
        { id: "files-many", key: "files.many", pluralCategory: "many" },
        { id: "files-few", key: "files.few", pluralCategory: "few" },
      ],
    };
    const shown = withOtherLocalePluralForms([form("one", "%d file"), other]);
    expect(shown.map((entry) => [entry.id, entry.sourceText])).toEqual([
      ["files-one", "%d file"],
      ["files-few", "%d files"],
      ["files-many", "%d files"],
      ["files-other", "%d files"],
    ]);
  });
});

describe("All languages with an Android plural in a German queue", () => {
  // German has no few or many, so its queue leaves Polish few and many out.
  const germanQueue = [
    { ...form("one", "%d file"), targetLocale: "de-DE" },
    {
      ...form("other", "%d files"),
      targetLocale: "de-DE",
      otherLocalePluralForms: [
        { id: "files-few", key: "files.few", pluralCategory: "few" },
        { id: "files-many", key: "files.many", pluralCategory: "many" },
      ],
    },
  ];

  it("shows and saves the Polish forms the queue left out", async () => {
    renderWithContentEditorProviders(
      <ContentEditorMultilingualTable
        config={{ ...config, sourceLocale: "en" }}
        segments={germanQueue}
        selectedSegmentId="files-one"
      />,
    );
    const german = await screen.findByRole("button", { name: "Edit files in German (Germany)" });
    expect(german).not.toHaveTextContent("few");

    fireEvent.click(await screen.findByRole("button", { name: "Edit files in Polish (Poland)" }));
    const many = await screen.findByRole("textbox", { name: "Translation for the many form" });
    fireEvent.change(many, { target: { value: "%d plików" } });
    fireEvent.keyDown(many, { key: "Enter" });

    await waitFor(() => expect(saveTranslation).toHaveBeenCalledTimes(1));
    expect(saveTranslation).toHaveBeenCalledWith(
      expect.objectContaining({ id: "files-many", key: "files.many", pluralCategory: "many" }),
      "pl-PL",
      "%d plików",
    );
  });
});

describe("All languages plural cell and the tool panels", () => {
  it("tells the panels which form is being edited", async () => {
    const onSelectCell = vi.fn();
    renderWithContentEditorProviders(
      <ContentEditorMultilingualTable
        config={config}
        segments={[...forms]}
        selectedSegmentId="files-one"
        onSelectCell={onSelectCell}
      />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit files in Polish (Poland)" }));
    await screen.findByRole("textbox", { name: "Translation for the few form" });
    // It opens on the first empty form.
    await waitFor(() =>
      expect(onSelectCell).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: "files-few" }),
        "pl-PL",
        expect.objectContaining({ text: "" }),
      ),
    );

    fireEvent.focus(screen.getByRole("textbox", { name: "Translation for the one form" }));
    await waitFor(() =>
      expect(onSelectCell).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: "files-one" }),
        "pl-PL",
        expect.objectContaining({ text: "%d plik" }),
      ),
    );
    const [, , oneCell] = onSelectCell.mock.lastCall!;
    const [, , fewCell] = onSelectCell.mock.calls.find(([segment]) => segment.id === "files-few")!;
    expect(oneCell.key).not.toBe(fewCell.key);
  });

  it("offers Try again when a form's translation could not be read", async () => {
    failing.add("pl-PL:files-few");
    renderWithContentEditorProviders(
      <ContentEditorMultilingualTable
        config={config}
        segments={[...forms]}
        selectedSegmentId="files-one"
      />,
    );
    const retry = await screen.findByRole("button", { name: "Try again" });
    failing.clear();
    fireEvent.click(retry);
    expect(
      await screen.findByRole("button", { name: "Edit files in Polish (Poland)" }),
    ).toHaveTextContent("%d plik");
  });
});
