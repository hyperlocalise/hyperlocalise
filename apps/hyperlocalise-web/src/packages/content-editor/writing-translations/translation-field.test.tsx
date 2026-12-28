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

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";

import { recoverMarkdownMarkupTokens } from "@/packages/strings/showing-messages/markdown-markup";

import { ContentEditorMessagePreview } from "@/packages/strings/showing-messages/message-preview";

import { ShowSpacesProvider } from "@/packages/strings/showing-messages/hidden-character-marks";

import { ContentEditorTargetEditor } from "./translation-field";
import { insertTextIntoActiveContentEditorTarget } from "@/packages/content-editor/inserting-characters/target-insert";

function typeIntoField(text: string) {
  expect(insertTextIntoActiveContentEditorTarget(text)).toBe(true);
}

const md0 = "\u001eHLMDPH_8E6DFE8F53EA_0\u001f";
const md1 = "\u001eHLMDPH_0EB5FD589564_1\u001f";
const md2 = "\u001eHLMDPH_AAAAAAAAAAAA_2\u001f";
const md3 = "\u001eHLMDPH_BBBBBBBBBBBB_3\u001f";

const HELP_CENTER_URL =
  "https://www.intercom.com/help/en/articles/56644-customize-your-help-center";
const MULTI_HELP_URL =
  "https://www.intercom.com/help/en/articles/8170953-create-and-manage-multiple-help-centers";

describe("ContentEditorMessagePreview office tokens", () => {
  it("shows one line per formatting run without OX labels", () => {
    const open = "\u001eHLOXPH_6F30_0\u001f";
    const close = "\u001eHLOXPH_6330_1\u001f";

    renderWithIntl(<ContentEditorMessagePreview message={`${open}Serves ${close}8 people`} />);

    expect(screen.getByText("Serves")).toBeInTheDocument();
    expect(screen.getByText("8 people")).toBeInTheDocument();
    expect(screen.queryByText(/OX#/)).not.toBeInTheDocument();
    expect(screen.queryByText(/HLOXPH_/)).not.toBeInTheDocument();
  });
});

describe("ContentEditorMessagePreview markdown display", () => {
  it("hides Intercom heading ids", () => {
    renderWithIntl(
      <ContentEditorMessagePreview
        message={`Use Articles to power Fin AI Agent and Fin AI Copilot ${md0}`}
        companionMessage="Nutzen Sie Articles als Grundlage {#h_8b76258d80}"
      />,
    );

    expect(
      screen.getByText("Use Articles to power Fin AI Agent and Fin AI Copilot"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/#h_8b76258d80/)).not.toBeInTheDocument();
    expect(screen.queryByText("MD#0")).not.toBeInTheDocument();
  });

  it("renders Intercom links as anchors instead of markdown or MD chips", () => {
    renderWithIntl(
      <ContentEditorMessagePreview
        message={`${md0}Customize your Help Center to match your branding${md1} or use ${md2}Multi Help Center${md3} for various products/brands.`}
        companionMessage={`[Passen Sie ihr Help Center an Ihre Marke an](${HELP_CENTER_URL}) oder nutzen Sie [Multi Help Center](${MULTI_HELP_URL}) für verschiedene Produkte/Marken.`}
      />,
    );

    expect(
      screen.getByRole("link", { name: "Customize your Help Center to match your branding" }),
    ).toHaveAttribute("href", HELP_CENTER_URL);
    expect(screen.getByRole("link", { name: "Multi Help Center" })).toHaveAttribute(
      "href",
      MULTI_HELP_URL,
    );
    expect(screen.queryByText("MD#0")).not.toBeInTheDocument();
    expect(screen.queryByText(/\]\(/)).not.toBeInTheDocument();
  });
});

describe("ContentEditorTargetEditor dual-sentinel markdown display", () => {
  const HELP_CENTER_FIN_URL =
    "https://www.intercom.com/help/en/articles/1970126-get-started-with-help-center";
  const COLLECTION_FIN_URL =
    "https://www.intercom.com/help/en/articles/56647-create-collections-in-your-help-center";

  it("renders Fin callout links without MD chips when both sides use sentinels", async () => {
    const sourceTemplate = `For a public article to be enabled for Fin, it must be published, part of a live ${md0}Help Center${md1} and in a ${md2}collection.${md3}`;
    const englishRaw = `For a public article to be enabled for Fin, it must be published, part of a live [Help Center](${HELP_CENTER_FIN_URL}) and in a [collection.](${COLLECTION_FIN_URL})`;
    const germanRaw = `Damit ein öffentlicher Artikel für Fin aktiviert werden kann, muss er veröffentlicht, Teil eines aktiven [Hilfe-Centers](${HELP_CENTER_FIN_URL}) und in einer [Sammlung](${COLLECTION_FIN_URL}) sein.`;
    const sourceProtected = recoverMarkdownMarkupTokens(sourceTemplate, englishRaw)!;
    const targetProtected = recoverMarkdownMarkupTokens(sourceTemplate, germanRaw)!;

    renderWithIntl(
      <ContentEditorTargetEditor
        locale="de-DE"
        sourceText={sourceProtected}
        value={targetProtected}
        onChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Hilfe-Centers" })).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: "Sammlung" })).toBeInTheDocument();
    expect(screen.queryByText("MD#0")).not.toBeInTheDocument();
    expect(screen.queryByText(/HLMDPH/)).not.toBeInTheDocument();
  });
});

describe("ContentEditorTargetEditor markdown display", () => {
  it("keeps plain text mode for .txt sources even when the segment looks like markdown", async () => {
    renderWithIntl(
      <ContentEditorTargetEditor
        locale="de-DE"
        sourcePath="docs/notes.txt"
        sourceText="# Heading"
        value="# Überschrift"
        onChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("# Überschrift")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "MD#0" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("hides heading ids and structural MD required tokens", async () => {
    renderWithIntl(
      <ContentEditorTargetEditor
        locale="de-DE"
        sourceText={`Use Articles to power Fin AI Agent and Fin AI Copilot ${md0}`}
        value="Nutzen Sie Articles als Grundlage {#h_8b76258d80}"
        onChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Nutzen Sie Articles als Grundlage")).toBeInTheDocument();
    });
    expect(screen.queryByText(/#h_8b76258d80/)).not.toBeInTheDocument();
    expect(screen.queryByText("Required tokens")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "MD#0" })).not.toBeInTheDocument();
  });

  it("hides Office formatting tokens and restores them on save", async () => {
    const open = "\u001eHLOXPH_6F30_0\u001f";
    const close = "\u001eHLOXPH_6330_1\u001f";
    const sourceText = `${open}Serves ${close}8 people`;
    const onChange = vi.fn();

    renderWithIntl(
      <ContentEditorTargetEditor
        locale="de-DE"
        sourceText={sourceText}
        value={`${open}4人分${close}8人`}
        onChange={onChange}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("4人分")).toBeInTheDocument();
      expect(screen.getByText("8人")).toBeInTheDocument();
    });
    expect(screen.queryByText(/OX#/)).not.toBeInTheDocument();
    expect(screen.queryByText("Required tokens")).not.toBeInTheDocument();

    await waitFor(() => {
      expect(document.querySelector(".tiptap")).toBeTruthy();
    });
    typeIntoField("!");

    await waitFor(() => {
      expect(onChange).toHaveBeenCalled();
    });
    const lastValue = onChange.mock.calls.at(-1)?.[0] as string;
    expect(lastValue).toBe(`${open}!4人分${close}8人`);
  });

  it("opens an untranslated joined segment with a line per paragraph and no change", async () => {
    const joinPoint = "\u001eHLJNPH_0_1\u001f";
    const onChange = vi.fn();
    function Editor() {
      const [value, setValue] = useState("");
      return (
        <ContentEditorTargetEditor
          locale="de-DE"
          sourceText={`The quick brown fox${joinPoint}jumps over the lazy dog.`}
          value={value}
          onChange={(next) => {
            onChange(next);
            setValue(next);
          }}
        />
      );
    }
    renderWithIntl(<Editor />);

    await waitFor(() => {
      expect(document.querySelectorAll(".tiptap p")).toHaveLength(2);
    });
    expect(onChange).not.toHaveBeenCalled();

    typeIntoField("Le vif renard brun");

    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith(`Le vif renard brun${joinPoint}`);
    });
    expect(document.querySelectorAll(".tiptap p")).toHaveLength(2);
  });

  it("keeps ICU required tokens while hiding markdown link tokens", async () => {
    renderWithIntl(
      <ContentEditorTargetEditor
        locale="de-DE"
        sourceText={`Hello {name}, see ${md0}docs${md1}`}
        value={`Hallo {name}, siehe [docs](https://example.com/docs)`}
        onChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "{name}" })).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "MD#0" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "MD#1" })).not.toBeInTheDocument();
  });

  it("writes recovered sentinels when a markdown heading is edited", async () => {
    const onChange = vi.fn();
    const sourceText = `Use Articles to power Fin AI Agent and Fin AI Copilot ${md0}`;
    renderWithIntl(
      <ContentEditorTargetEditor
        locale="de-DE"
        sourceText={sourceText}
        value="Nutzen Sie Articles als Grundlage {#h_8b76258d80}"
        onChange={onChange}
      />,
    );

    await waitFor(() => {
      expect(document.querySelector(".tiptap")).toBeTruthy();
    });
    typeIntoField("!");

    await waitFor(() => {
      expect(onChange).toHaveBeenCalled();
    });

    const lastValue = onChange.mock.calls.at(-1)?.[0] as string;
    expect(lastValue).toMatch(/^Nutzen Sie Articles als Grundlage!/);
    expect(lastValue).toContain(md0);
    expect(lastValue).not.toContain("#h_8b76258d80");
  });

  it("does not use markdown CAT display for .txt sources even when text looks like markdown", async () => {
    renderWithIntl(
      <ContentEditorTargetEditor
        locale="de-DE"
        sourcePath="docs/notes.txt"
        sourceText="# Title"
        value="# Überschrift"
        onChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("# Überschrift")).toBeInTheDocument();
    });
    expect(document.querySelector(".tiptap h1")).not.toBeInTheDocument();
  });
});

describe("ContentEditorTargetEditor unicode insert", () => {
  it("inserts a registry character at the cursor", async () => {
    const onChange = vi.fn();
    renderWithIntl(
      <ContentEditorTargetEditor
        locale="de-DE"
        sourceText="Hello"
        value="Hello"
        onChange={onChange}
      />,
    );

    const editor = await waitFor(() => {
      const node = document.querySelector(".tiptap");
      expect(node).toBeTruthy();
      return node as HTMLElement;
    });

    const user = userEvent.setup();
    await user.click(editor);
    expect(insertTextIntoActiveContentEditorTarget("€")).toBe(true);

    await waitFor(() => {
      expect(onChange).toHaveBeenCalled();
    });
    expect(onChange.mock.calls.at(-1)?.[0]).toContain("€");
  });
});

describe("hidden characters", () => {
  const marks = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLElement>("[data-hidden-character]")].map((mark) => [
      mark.title,
      mark.textContent,
    ]);

  function Field({ showSpaces, onChange }: { showSpaces: boolean; onChange: () => void }) {
    const [value, setValue] = useState("10 km\nweiter");
    return (
      <ShowSpacesProvider value={showSpaces}>
        <ContentEditorTargetEditor
          locale="de-DE"
          sourceText="10 km\nahead"
          value={value}
          onChange={(next) => {
            onChange();
            setValue(next);
          }}
        />
        <output>{value}</output>
      </ShowSpacesProvider>
    );
  }

  it("marks a non-breaking space as it is typed, and saves only the character", async () => {
    const { container } = renderWithIntl(<Field showSpaces={false} onChange={vi.fn()} />);
    await screen.findByRole("textbox");
    expect(marks(container)).toEqual([]);

    typeIntoField("\u00a0");

    await waitFor(() => expect(marks(container)).toEqual([["Non-breaking space", "\u00a0"]]));
    expect(container.querySelector("output")?.textContent).toContain("\u00a0");
    expect(container.querySelector("output")?.textContent).not.toContain("°");
  });

  it("marks spaces and line breaks when people ask for it, without changing the text", async () => {
    const onChange = vi.fn();
    const { container, rerender } = renderWithIntl(
      <Field showSpaces={false} onChange={onChange} />,
    );
    await screen.findByRole("textbox");

    rerender(<Field showSpaces onChange={onChange} />);
    await waitFor(() => expect(marks(container)).toEqual([["Space", " "]]));
    expect(container.querySelectorAll("[data-hidden-line-break]")).toHaveLength(1);

    rerender(<Field showSpaces={false} onChange={onChange} />);
    await waitFor(() => expect(marks(container)).toEqual([]));
    expect(onChange).not.toHaveBeenCalled();
  });

  it("marks them in the source, also in a glossary term", () => {
    const { container } = renderWithIntl(
      <ContentEditorMessagePreview
        message={"Press Power\u00a0off, {name}\u200b"}
        highlightTokens={["Power\u00a0off"]}
        highlightStatus="glossary"
      />,
    );
    expect(marks(container).map(([, char]) => char)).toEqual(["\u00a0", "\u200b"]);
  });
});
