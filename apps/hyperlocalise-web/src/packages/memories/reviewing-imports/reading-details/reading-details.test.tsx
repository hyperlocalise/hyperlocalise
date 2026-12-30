// @vitest-environment happy-dom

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
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";

import { finishedImport } from "../memory-import.fixture";
import { ImportDetails, ImportedLanguages, ImportFailure } from "./import-details";
import { ImportDiagnosticList } from "./import-diagnostics";
import { memoryImportCountItems } from "./import-results";
import { memoryImportSamples } from "./import-samples";

describe("ImportDiagnosticList", () => {
  it("renders a zero-based diagnostic unit index", () => {
    renderWithIntl(
      <ImportDiagnosticList
        diagnostics={[
          {
            severity: "warning",
            code: "invalid_unit",
            message: "The first unit needs attention.",
            unitIndex: 0,
          },
        ]}
      />,
    );

    expect(screen.getByText("Unit 0")).toBeInTheDocument();
    expect(screen.getByText("The first unit needs attention.")).toBeInTheDocument();
  });
});

describe("memoryImportCountItems", () => {
  it("shows the exported entry count for an export", () => {
    const items = memoryImportCountItems({
      operation: "export",
      counts: { entries: 12 },
    });

    expect(items).toEqual([{ label: expect.objectContaining({ id: "Uc7/iaCod8" }), value: 12 }]);
  });

  it("keeps import metrics for an import", () => {
    const items = memoryImportCountItems({
      operation: "import",
      counts: {
        totalRead: 3,
        created: 2,
        updated: 1,
        variantCreated: 4,
        skipped: 0,
        warned: 1,
        failed: 0,
      },
    });

    expect(items.map((item) => item.value)).toEqual([3, 2, 1, 4, 0, 1, 0]);
  });

  it("does not invent import zeros when an export has no entry count yet", () => {
    expect(memoryImportCountItems({ operation: "export", counts: null })).toEqual([]);
  });
});

describe("memoryImportSamples", () => {
  it("returns well-formed samples and skips malformed entries", () => {
    const samples = memoryImportSamples({
      counts: {
        samples: [
          { sourceLocale: "en", targetLocale: "ms", sourceText: "Hello", targetText: "Helo" },
          { sourceText: "Missing target" },
          "not-an-object",
          { sourceText: "Second", targetText: "Kedua" },
        ],
      },
    });
    expect(samples).toEqual([
      { sourceLocale: "en", targetLocale: "ms", sourceText: "Hello", targetText: "Helo" },
      { sourceLocale: "", targetLocale: "", sourceText: "Second", targetText: "Kedua" },
    ]);
  });

  it("caps samples at five entries", () => {
    const makeSample = (index: number) => ({ sourceText: `s${index}`, targetText: `t${index}` });
    const samples = memoryImportSamples({
      counts: { samples: Array.from({ length: 8 }, (_, index) => makeSample(index)) },
    });
    expect(samples).toHaveLength(5);
    expect(samples[0]).toEqual({
      sourceLocale: "",
      targetLocale: "",
      sourceText: "s0",
      targetText: "t0",
    });
  });

  it("returns an empty list when counts carry no samples", () => {
    expect(memoryImportSamples({ counts: null })).toEqual([]);
    expect(memoryImportSamples({ counts: {} })).toEqual([]);
  });
});

describe("ImportFailure", () => {
  it("shows the recorded reason when an export fails", () => {
    renderWithIntl(
      <ImportFailure
        operation="export"
        failureCode="export_failed"
        failureMessage="The export file could not be written."
      />,
    );

    expect(screen.getByText("Export failed")).toBeInTheDocument();
    expect(screen.getByText("The export file could not be written.")).toBeInTheDocument();
    expect(screen.queryByText("export_failed")).not.toBeInTheDocument();
  });

  it("falls back to the code, and says when there is no reason at all", () => {
    const { unmount } = renderWithIntl(
      <ImportFailure operation="export" failureCode="export_failed" failureMessage="   " />,
    );
    expect(screen.getByText("export_failed")).toBeInTheDocument();
    unmount();

    renderWithIntl(<ImportFailure operation="import" failureCode={null} />);
    expect(screen.getByText("No reason was recorded. Try again.")).toBeInTheDocument();
  });
});

describe("ImportDetails", () => {
  it("says in words which languages and choices an import ran with", () => {
    const memoryImport = finishedImport({
      headerSrclang: "*all*",
      options: {
        localeMapping: { en: "en-US", ja: null },
        reviewStatus: "approved",
        conflictMode: "overwrite",
      },
    });
    renderWithIntl(
      <>
        <ImportDetails memoryName="Marketing site" memoryImport={memoryImport} />
        <ImportedLanguages memoryImport={memoryImport} />
      </>,
    );

    expect(screen.getByText("from en")).toBeInTheDocument();
    expect(screen.getByText("Not imported")).toBeInTheDocument();
    expect(screen.getByText("Approved")).toBeInTheDocument();
    expect(screen.getByText("Overwritten")).toBeInTheDocument();
  });

  it("names the source language of a TMX file only when the file does", () => {
    const { unmount } = renderWithIntl(
      <ImportDetails
        memoryName="Marketing site"
        memoryImport={finishedImport({ headerSrclang: "en-US", options: {} })}
      />,
    );
    expect(screen.getByText("Source language")).toBeInTheDocument();
    unmount();

    renderWithIntl(
      <ImportDetails
        memoryName="Marketing site"
        memoryImport={finishedImport({ headerSrclang: "*all*", options: {} })}
      />,
    );
    expect(screen.queryByText("Source language")).not.toBeInTheDocument();
  });
});
