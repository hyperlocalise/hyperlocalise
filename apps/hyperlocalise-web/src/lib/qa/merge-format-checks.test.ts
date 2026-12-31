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
import { describe, expect, it, vi } from "vite-plus/test";

import { mergeLiveAndScanFormatChecks, withoutAcceptedSpelling } from "./merge-format-checks";

describe("mergeLiveAndScanFormatChecks", () => {
  it("keeps scan findings when live has not run", () => {
    expect(
      mergeLiveAndScanFormatChecks(
        [],
        [
          {
            id: "qa-not-localized",
            label: "Translation",
            status: "fail",
            message: "Target value is empty.",
            category: "qa",
          },
        ],
      ),
    ).toEqual([expect.objectContaining({ id: "qa-not-localized" })]);
  });

  it("keeps every custom check, and the live copy of one the scan also found", () => {
    const check = (id: string, message: string) => ({
      id: `qa-custom-check:${id}`,
      label: "Custom check",
      status: "warn" as const,
      message,
      category: "qa" as const,
    });
    const merged = mergeLiveAndScanFormatChecks(
      [check("rule-1", "No cheap: a"), check("rule-2", "Formal: b")],
      [check("No cheap: a", "No cheap: a"), check("Name: c", "Name: c")],
    );
    expect(merged.map(({ id }) => id).toSorted()).toEqual([
      "qa-custom-check:Name: c",
      "qa-custom-check:rule-1",
      "qa-custom-check:rule-2",
    ]);
  });

  it("keeps every grammar mistake that the scan found in a string", () => {
    const grammar = (message: string) => ({
      id: `qa-grammar:${message}`,
      label: "Grammar",
      status: "warn" as const,
      message,
      category: "qa" as const,
    });
    const live = [
      {
        id: "length",
        label: "Length",
        status: "pass" as const,
        message: "",
        category: "length" as const,
      },
    ];
    expect(
      mergeLiveAndScanFormatChecks(live, [grammar("Wrong case."), grammar("Wrong tense.")]),
    ).toHaveLength(3);
  });

  it("prefers live checks for the same family", () => {
    const merged = mergeLiveAndScanFormatChecks(
      [
        {
          id: "qa-not-localized",
          label: "Translation",
          status: "fail",
          message: "Target value is empty.",
          category: "qa",
        },
      ],
      [
        {
          id: "qa-not-localized",
          label: "Translation",
          status: "fail",
          message: "From last scan",
          category: "qa",
        },
      ],
    );

    expect(merged).toHaveLength(1);
    expect(merged[0]?.message).toBe("Target value is empty.");
  });

  it("drops scan placeholder findings when live format checks ran", () => {
    const merged = mergeLiveAndScanFormatChecks(
      [
        {
          id: "format-parity",
          label: "Placeholders",
          status: "pass",
          message: "Placeholders match.",
          category: "placeholder",
        },
      ],
      [
        {
          id: "scan-placeholder-mismatch",
          label: "Placeholders",
          status: "fail",
          message: "Target is missing placeholders ({name}).",
          category: "placeholder",
        },
      ],
    );

    expect(merged.map((check) => check.id)).toEqual(["format-parity"]);
  });

  it("keeps scan findings when go-svc is unavailable", () => {
    const merged = mergeLiveAndScanFormatChecks(
      [
        {
          id: "validation-unavailable",
          label: "Validation",
          status: "warn",
          message: "Could not reach validation.",
          category: "qa",
        },
      ],
      [
        {
          id: "qa-same-as-source",
          label: "Same as source",
          status: "warn",
          message: "Target value matches source.",
          category: "qa",
        },
      ],
    );

    expect(merged.map((check) => check.id)).toEqual([
      "validation-unavailable",
      "qa-same-as-source",
    ]);
  });
});

describe("withoutAcceptedSpelling", () => {
  const TEXT = "Ouvrez Zorblax et Vexqil.";
  const spelling = (word: string) => ({
    id: "spelling",
    label: "Spelling",
    status: "warn" as const,
    message: `"${word}" may be misspelled.`,
    category: "spelling" as const,
    relatedTokens: [word, "Suggestion"],
  });

  it("drops a spelling finding once a dictionary accepts its word", () => {
    const checks = [spelling("Zorblax"), spelling("Vexqil")];

    expect(withoutAcceptedSpelling(checks, TEXT, (word) => word === "Zorblax")).toEqual([
      spelling("Vexqil"),
    ]);
  });

  it("looks at the flagged word only, and only at spelling checks", () => {
    const glossary = { ...spelling("Zorblax"), id: "glossary", category: "glossary" as const };
    const checks = [spelling("Vexqil"), glossary];

    expect(
      withoutAcceptedSpelling(checks, TEXT, (word) => word === "Zorblax" || word === "Suggestion"),
    ).toEqual(checks);
  });

  it("asks about the word in the text that was checked", () => {
    const acceptsWord = vi.fn(() => true);

    expect(withoutAcceptedSpelling([spelling("Zorblax")], TEXT, acceptsWord)).toEqual([]);
    expect(acceptsWord).toHaveBeenCalledWith("Zorblax", TEXT);
  });
});
