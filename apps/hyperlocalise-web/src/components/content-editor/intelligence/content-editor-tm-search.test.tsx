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

import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { resetContentEditorTargetInsertForTests } from "@/components/content-editor/editor/content-editor-target-insert";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorTmSearchBody, highlightPhrase } from "./content-editor-tm-search";
import {
  ContentEditorTmSearchContext,
  type ContentEditorTmSearch,
  type ContentEditorTmSearchEntry,
  type ContentEditorTmSearchResults,
} from "./content-editor-tm-search-context";

const entry: ContentEditorTmSearchEntry = {
  id: "entry-1",
  memoryName: "Product memory",
  sourceText: "Save your changes",
  targetText: "Enregistrez vos modifications",
  sourceLocale: "en-US",
  targetLocale: "fr-FR",
  updatedAt: "2026-12-03T10:00:00.000Z",
  modifiedByName: "Ada Lovelace",
};

function results(
  partial: Partial<ContentEditorTmSearchResults> = {},
): ContentEditorTmSearchResults {
  return { translationMemoryEntries: [], glossaryTerms: [], translatedStrings: [], ...partial };
}

const memoryResults = results({ translationMemoryEntries: [entry] });

function renderSearch(search: ContentEditorTmSearch["search"], onInsert?: (text: string) => void) {
  return renderWithContentEditorProviders(
    <ContentEditorTmSearchContext.Provider value={{ search }}>
      <ContentEditorTmSearchBody onInsert={onInsert} />
    </ContentEditorTmSearchContext.Provider>,
  );
}

describe("ContentEditorTmSearchBody", () => {
  afterEach(() => {
    resetContentEditorTargetInsertForTests();
  });

  it("renders nothing where search is not offered", () => {
    const { container } = renderWithContentEditorProviders(<ContentEditorTmSearchBody />);
    expect(container).toBeEmptyDOMElement();
  });

  it("searches for the typed phrase and shows who changed each entry", async () => {
    const user = userEvent.setup();
    const search = vi.fn().mockResolvedValue(memoryResults);
    renderSearch(search);

    await user.type(screen.getByLabelText("Word or phrase"), "your changes{Enter}");

    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({ query: "your changes", scope: "both" }),
    );
    expect(await screen.findByText("Enregistrez vos modifications")).toBeInTheDocument();
    expect(screen.getByText(/by Ada Lovelace/)).toBeInTheDocument();
    expect(screen.getByText(/Product memory/)).toBeInTheDocument();
  });

  it("narrows the results to one kind without searching again", async () => {
    const user = userEvent.setup();
    const search = vi.fn().mockResolvedValue(memoryResults);
    renderSearch(search);

    await user.type(screen.getByLabelText("Word or phrase"), "vos{Enter}");
    await screen.findByText("1 entry");
    await user.click(screen.getByRole("button", { name: "Glossary" }));

    expect(screen.queryByText("1 entry")).not.toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "TM" }));
    expect(screen.getByText("1 entry")).toBeInTheDocument();
  });

  it("inserts a result's target text", async () => {
    const user = userEvent.setup();
    const onInsert = vi.fn();
    renderSearch(vi.fn().mockResolvedValue(memoryResults), onInsert);

    await user.type(screen.getByLabelText("Word or phrase"), "save{Enter}");
    await user.click(await screen.findByRole("button", { name: "Insert" }));

    expect(onInsert).toHaveBeenCalledWith("Enregistrez vos modifications");
  });

  it("hides insert when the translation cannot be edited", async () => {
    const user = userEvent.setup();
    renderSearch(vi.fn().mockResolvedValue(memoryResults));

    await user.type(screen.getByLabelText("Word or phrase"), "save{Enter}");
    await screen.findByText("Enregistrez vos modifications");

    expect(screen.queryByRole("button", { name: "Insert" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });

  it("says so when nothing matches, and when the search fails", async () => {
    const user = userEvent.setup();
    const search = vi
      .fn()
      .mockResolvedValueOnce(results())
      .mockRejectedValueOnce(new Error("down"));
    renderSearch(search);

    const input = screen.getByLabelText("Word or phrase");
    await user.type(input, "zebra{Enter}");
    expect(await screen.findByText(/Nothing in the translation memory/)).toBeInTheDocument();

    await user.type(input, "{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't search the translation memory",
    );
  });
});

describe("ContentEditorTmSearchBody results from glossaries and the project", () => {
  afterEach(() => {
    resetContentEditorTargetInsertForTests();
  });

  it("groups glossary terms and translated strings under their own headings", async () => {
    const user = userEvent.setup();
    const onInsert = vi.fn();
    renderSearch(
      vi.fn().mockResolvedValue(
        results({
          glossaryTerms: [
            {
              conceptId: "concept-1",
              glossaryName: "Product terms",
              sourceTerm: "Save draft",
              targetTerm: "Enregistrer le brouillon",
              forbidden: false,
            },
          ],
          translatedStrings: [
            {
              translationKeyId: "key-1",
              key: "editor.save",
              sourceText: "Save your draft",
              targetText: "Enregistrez votre brouillon",
              updatedAt: "2026-12-01T10:00:00.000Z",
            },
          ],
        }),
      ),
      onInsert,
    );

    await user.type(screen.getByLabelText("Word or phrase"), "draft{Enter}");

    const glossary = await screen.findByRole("region", { name: "Glossary" });
    expect(glossary).toHaveTextContent("Enregistrer le brouillon");
    expect(glossary).toHaveTextContent("Product terms");
    const strings = screen.getByRole("region", { name: "Translated in this project" });
    expect(strings).toHaveTextContent("editor.save");
    expect(screen.queryByRole("region", { name: "Translation memory" })).not.toBeInTheDocument();

    await user.click(screen.getAllByRole("button", { name: "Insert" })[1]!);
    expect(onInsert).toHaveBeenCalledWith("Enregistrez votre brouillon");
  });

  it("marks a forbidden term and never inserts it, and says when a term has no translation", async () => {
    const user = userEvent.setup();
    renderSearch(
      vi.fn().mockResolvedValue(
        results({
          glossaryTerms: [
            {
              conceptId: "concept-1",
              glossaryName: "Product terms",
              sourceTerm: "Cart",
              targetTerm: "Caddie",
              forbidden: true,
            },
            {
              conceptId: "concept-2",
              glossaryName: "Product terms",
              sourceTerm: "Cart total",
              targetTerm: "",
              forbidden: false,
            },
          ],
        }),
      ),
      vi.fn(),
    );

    await user.type(screen.getByLabelText("Word or phrase"), "cart{Enter}");

    expect(await screen.findByText("Do not use")).toBeInTheDocument();
    expect(screen.getByText("No translation yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Insert" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Copy" })).toHaveLength(1);
  });
});

describe("highlightPhrase", () => {
  it("marks every occurrence regardless of case and treats the phrase literally", () => {
    const { container } = renderWithContentEditorProviders(
      <p>{highlightPhrase("Save (1) and save (1) again", "save (1)")}</p>,
    );
    const marks = container.querySelectorAll("mark");
    expect([...marks].map((mark) => mark.textContent)).toEqual(["Save (1)", "save (1)"]);
  });

  it("returns the text unchanged for an empty phrase", () => {
    expect(highlightPhrase("Hello", "  ")).toBe("Hello");
  });
});
