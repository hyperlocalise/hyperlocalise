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
import { describe, expect, it } from "vite-plus/test";

import { getIntlShape } from "@/lib/app-i18n/intl";

import {
  containsGlossaryTerm,
  glossaryFormatChecksForSegment,
  glossarySourceTermsToHighlight,
} from "./content-editor-glossary-checks";
import type { ContentEditorGlossaryTerm } from "@/components/content-editor/shared/types";

const testIntl = getIntlShape("en");

const glossaryTerms: ContentEditorGlossaryTerm[] = [
  {
    id: "term-dashboard",
    source: "Dashboard",
    target: "Bảng điều khiển",
    approved: true,
    forbidden: false,
  },
  {
    id: "term-review-forbidden",
    source: "Review",
    target: "Đánh giá",
    approved: false,
    forbidden: true,
  },
];

describe("containsGlossaryTerm", () => {
  it("matches whole words case-insensitively", () => {
    expect(containsGlossaryTerm("Open the Dashboard settings", "Dashboard")).toBe(true);
    expect(containsGlossaryTerm("Open the dashboard settings", "Dashboard")).toBe(true);
    expect(containsGlossaryTerm("Open the Dashboards settings", "Dashboard")).toBe(false);
  });

  it("uses unicode word boundaries for multi-word target terms", () => {
    expect(containsGlossaryTerm("Mở Bảng điều khiển", "Bảng điều khiển")).toBe(true);
    expect(containsGlossaryTerm("xềBảng điều khiển", "Bảng điều khiển")).toBe(false);
  });
});

describe("glossaryFormatChecksForSegment", () => {
  it("returns a pass check when approved glossary terms are used correctly", () => {
    const checks = glossaryFormatChecksForSegment(
      "Dashboard card showing pending reviews",
      "Thẻ Bảng điều khiển hiển thị các mục đang chờ",
      glossaryTerms,
      testIntl,
    );

    expect(checks).toEqual([
      expect.objectContaining({
        id: "glossary-compliance",
        status: "pass",
        category: "glossary",
      }),
    ]);
  });

  it("flags forbidden terms that appear in the target", () => {
    const checks = glossaryFormatChecksForSegment(
      "Review awaiting approval",
      "Đánh giá đang chờ phê duyệt",
      glossaryTerms,
      testIntl,
    );

    expect(checks).toEqual([
      expect.objectContaining({
        id: "glossary-forbidden-term-review-forbidden",
        status: "fail",
        category: "glossary",
        relatedTokens: ["Đánh giá"],
      }),
    ]);
  });

  it("flags a forbidden target term even when it differs from the source term", () => {
    const checks = glossaryFormatChecksForSegment(
      "Cancel the booking",
      "Bitte Stornierung vermeiden",
      [
        {
          id: "term-cancel-forbidden",
          source: "Cancel",
          target: "Stornierung",
          approved: false,
          forbidden: true,
        },
      ],
      testIntl,
    );

    expect(checks).toEqual([
      expect.objectContaining({
        id: "glossary-forbidden-term-cancel-forbidden",
        status: "fail",
        category: "glossary",
        relatedTokens: ["Stornierung"],
      }),
    ]);
  });

  it("warns when a required glossary rendering is missing from the target", () => {
    const checks = glossaryFormatChecksForSegment(
      "Open Dashboard settings",
      "Mở cài đặt",
      glossaryTerms,
      testIntl,
    );

    expect(checks).toEqual([
      expect.objectContaining({
        id: "glossary-missing-term-dashboard",
        status: "warn",
        category: "glossary",
      }),
    ]);
  });

  it("warns when an untranslatable source term is missing from the target", () => {
    const checks = glossaryFormatChecksForSegment(
      "Welcome to Hyperlocalise",
      "Bienvenue",
      [
        {
          id: "brand-term",
          source: "Hyperlocalise",
          target: "Hyperlocalise",
          approved: true,
          forbidden: false,
        },
      ],
      testIntl,
    );

    expect(checks).toEqual([
      expect.objectContaining({
        id: "glossary-missing-brand-term",
        status: "warn",
        category: "glossary",
      }),
    ]);
  });

  it("does not warn for source-only translatable terms with an empty target", () => {
    const checks = glossaryFormatChecksForSegment(
      "Open Dashboard settings",
      "Mở cài đặt",
      [
        {
          id: "draft-term",
          source: "Dashboard",
          target: "",
          approved: false,
          forbidden: false,
        },
      ],
      testIntl,
    );

    expect(checks).toEqual([]);
  });

  it("returns no checks when the target is empty", () => {
    expect(glossaryFormatChecksForSegment("Dashboard", "", glossaryTerms, testIntl)).toEqual([]);
  });

  it("does not warn for unapproved non-forbidden terms", () => {
    const checks = glossaryFormatChecksForSegment(
      "Open Dashboard settings",
      "Mở cài đặt",
      [
        {
          id: "draft-term",
          source: "Dashboard",
          target: "Bảng điều khiển",
          approved: false,
          forbidden: false,
        },
      ],
      testIntl,
    );

    expect(checks).toEqual([]);
  });

  it("returns no checks when glossary terms are not relevant to the segment", () => {
    const checks = glossaryFormatChecksForSegment(
      "Save your work before closing",
      "Lưu công việc trước khi đóng",
      [
        {
          id: "term-dashboard",
          source: "Dashboard",
          target: "Bảng điều khiển",
          approved: true,
          forbidden: false,
        },
      ],
      testIntl,
    );

    expect(checks).toEqual([]);
  });
});

describe("banned terms from outside the string", () => {
  const chariot: ContentEditorGlossaryTerm = {
    id: "forbidden:chariot",
    source: "",
    target: "chariot",
    approved: false,
    forbidden: true,
    outsideSource: true,
  };

  it("flags one the translation uses, though the source has none of its concept's terms", () => {
    const checks = glossaryFormatChecksForSegment(
      "Open the basket",
      "Ouvrir le chariot",
      [chariot],
      testIntl,
    );

    expect(checks).toEqual([
      expect.objectContaining({
        id: "glossary-forbidden-forbidden:chariot",
        status: "fail",
        relatedTokens: ["chariot"],
      }),
    ]);
  });

  it("does not call a string with no glossary terms of its own compliant", () => {
    expect(
      glossaryFormatChecksForSegment("Open the basket", "Ouvrir le panier", [chariot], testIntl),
    ).toEqual([]);
  });
});

describe("glossarySourceTermsToHighlight", () => {
  it("lists each matched concept's source terms once, longest first, without outside terms", () => {
    expect(
      glossarySourceTermsToHighlight({
        glossaryConcepts: [
          {
            id: "g:c1",
            glossaryId: "g",
            glossaryName: "Product",
            primaryTerm: "checkout",
            translatable: true,
            sourceTerms: [
              { id: "s1", locale: "en-US", text: "checkout" },
              { id: "s2", locale: "en-US", text: "checkout page" },
            ],
            targetTerms: [],
          },
        ],
        glossaryTerms: [
          { id: "t1", source: "Checkout", target: "paiement", approved: true, forbidden: false },
          { id: "t2", source: "cart", target: "panier", approved: true, forbidden: false },
          {
            id: "t3",
            source: "",
            target: "chariot",
            approved: false,
            forbidden: true,
            outsideSource: true,
          },
        ],
      }),
    ).toEqual(["checkout page", "checkout", "cart"]);
  });
});
