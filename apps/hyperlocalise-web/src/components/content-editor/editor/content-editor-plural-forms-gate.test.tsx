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
import { parse } from "@formatjs/icu-messageformat-parser";
import { fireEvent, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import { ContentEditorPluralFormsGate } from "./content-editor-plural-forms-gate";

const SOURCE = "{count, plural, one {# file for {reviewer}} other {# files for {reviewer}}}";

function Host({
  layout,
  locale = "pl-PL",
  initial = "",
  sourceText = SOURCE,
  onChange = () => {},
}: {
  layout: "stacked" | "condensed";
  locale?: string;
  initial?: string;
  sourceText?: string;
  onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <ContentEditorPluralFormsGate
      layout={layout}
      sourceText={sourceText}
      messageFormat="icu"
      value={value}
      locale={locale}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
      renderRaw={() => (
        <textarea
          aria-label="Raw editor"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            onChange(event.target.value);
          }}
        />
      )}
    />
  );
}

function fields() {
  return screen.getAllByRole("textbox", { name: /Translation for the/ });
}

describe.each(["stacked", "condensed"] as const)("ContentEditorPluralFormsGate (%s)", (layout) => {
  it("shows one field per Polish form", () => {
    renderWithContentEditorProviders(<Host layout={layout} />);
    expect(fields().map((field) => field.getAttribute("aria-label"))).toEqual([
      "Translation for the one form",
      "Translation for the few form",
      "Translation for the many form",
      "Translation for the other form",
    ]);
  });

  it("shows six fields for Arabic", () => {
    renderWithContentEditorProviders(<Host layout={layout} locale="ar" />);
    expect(fields()).toHaveLength(6);
  });

  it("writes valid ICU in CLDR order as forms are filled", () => {
    const onChange = vi.fn();
    renderWithContentEditorProviders(<Host layout={layout} onChange={onChange} />);
    const texts = [
      "# plik {reviewer}",
      "# pliki {reviewer}",
      "# plików {reviewer}",
      "# pliku {reviewer}",
    ];
    fields().forEach((field, index) => {
      fireEvent.change(field, { target: { value: texts[index] } });
    });
    const saved = onChange.mock.lastCall?.[0] as string;
    expect(saved).toBe(
      "{count, plural, one {# plik {reviewer}} few {# pliki {reviewer}} many {# plików {reviewer}} other {# pliku {reviewer}}}",
    );
    expect(() => parse(saved)).not.toThrow();
  });

  it("flags an empty form and a lost placeholder on their own forms", () => {
    renderWithContentEditorProviders(
      <Host
        layout={layout}
        initial="{count, plural, one {# plik {reviewer}} few {# pliki} other {# pliku {reviewer}}}"
      />,
    );
    const [, few, many] = fields();
    expect(few).toHaveAttribute("aria-invalid", "true");
    expect(many).toHaveAttribute("aria-invalid", "true");
    expect(screen.getAllByText(/Missing \{reviewer\}/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Missing plural form/).length).toBeGreaterThan(0);
  });

  it("keeps the text when switching to ICU and back", () => {
    renderWithContentEditorProviders(
      <Host layout={layout} initial="{count, plural, one {# plik} other {# pliku}}" />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "ICU" }));
    const raw = screen.getByRole("textbox", { name: "Raw editor" });
    expect(raw).toHaveValue("{count, plural, one {# plik} other {# pliku}}");
    fireEvent.change(raw, {
      target: { value: "{count, plural, one {# plik} few {# pliki} other {# pliku}}" },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Forms" }));
    expect(fields()[1]).toHaveValue("# pliki");
  });

  it("stays in ICU while the raw text isn't the same plural", () => {
    renderWithContentEditorProviders(
      <Host layout={layout} initial="{count, plural, one {# plik} other {# pliku}}" />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "ICU" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Raw editor" }), {
      target: { value: "{count, plural, one {# plik" },
    });
    expect(screen.getByRole("radio", { name: "Forms" })).toBeDisabled();
  });

  it("doesn't flag forms on an untranslated string until one has text", () => {
    renderWithContentEditorProviders(<Host layout={layout} />);
    expect(fields().every((field) => field.getAttribute("aria-invalid") === "false")).toBe(true);
    fireEvent.change(fields()[0], { target: { value: "# plik {reviewer}" } });
    expect(fields()[1]).toHaveAttribute("aria-invalid", "true");
  });

  it("opens a target it can't split in the raw view", () => {
    renderWithContentEditorProviders(<Host layout={layout} initial="Plain text" />);
    expect(screen.getByRole("textbox", { name: "Raw editor" })).toHaveValue("Plain text");
    expect(screen.queryAllByRole("textbox", { name: /Translation for the/ })).toHaveLength(0);
  });

  it("leaves text around a plural to the raw editor", () => {
    renderWithContentEditorProviders(
      <Host layout={layout} sourceText="You have {count, plural, one {# item} other {# items}}" />,
    );
    expect(screen.getByRole("textbox", { name: "Raw editor" })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Forms" })).not.toBeInTheDocument();
  });
});
