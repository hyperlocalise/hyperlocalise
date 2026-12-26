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

import { toUxAuditFindings, type UxAuditJudgedFinding } from "./judge-pages";
import type { KnownUxAuditProblem, UxAuditSavedCapture } from "./store";

const region = { x: 0, y: 0.2, width: 0.5, height: 0.1 };

function capture(id: string, device: "phone" | "desktop"): UxAuditSavedCapture {
  return {
    id,
    auditMarketId: "market",
    storedFileId: `file_${id}`,
    url: "https://shop.example/pricing",
    page: "pricing",
    device,
    response: "200, text/html",
    loadMs: 900,
    position: 0,
    width: 390,
    height: 2000,
    evidence: {
      title: "Pricing",
      language: "en",
      elements: [{ id: "e3", selector: "main > p", text: "$49", region }],
    },
    createdAt: new Date(),
  };
}

const captures = [capture("one", "desktop"), capture("two", "phone")];

const judged: UxAuditJudgedFinding = {
  known: null,
  place: "c1.e3",
  onBothDevices: false,
  category: "prices",
  title: "Prices show in US dollars",
  headline: "Visitors from Japan see US dollar prices",
  reason: "They can't tell what they will pay.",
  advice: "Show yen.",
  found: "$49",
  expected: "¥7,400",
  captureNote: " ",
  impact: 8,
  confidence: 9,
  ease: 5,
};

describe("toUxAuditFindings", () => {
  it("puts a problem on its capture, at the place it is about", () => {
    expect(toUxAuditFindings([judged], captures)).toEqual([
      expect.objectContaining({
        captureId: "two",
        devices: ["phone"],
        element: "main > p",
        region,
        captureNote: null,
      }),
    ]);
    expect(
      toUxAuditFindings([{ ...judged, place: "c0", onBothDevices: true }], captures)[0],
    ).toMatchObject({
      captureId: "one",
      devices: ["phone", "desktop"],
      element: null,
      region: null,
    });
  });

  it("leaves out what points nowhere, repeats, or is only a guess", () => {
    const found = toUxAuditFindings(
      [
        { ...judged, place: "c7.e3" },
        { ...judged, place: "c1.e99" },
        { ...judged, place: "the footer" },
        { ...judged, confidence: 3 },
        { ...judged, impact: 1 },
        judged,
        { ...judged, title: "prices show in US Dollars", place: "c0.e3" },
      ],
      captures,
    );
    expect(found).toHaveLength(1);
  });

  it("keeps the problem of an earlier audit, whatever it is called now", () => {
    const known = [
      { id: "problem-1", title: "Dollar prices", reason: "", page: "pricing", url: "" },
    ] as unknown as KnownUxAuditProblem[];
    const found = toUxAuditFindings(
      [
        { ...judged, known: "p0" },
        { ...judged, known: "p0", title: "Said twice" },
        { ...judged, known: "p7", title: "Not one that we gave" },
      ],
      captures,
      known,
    );
    expect(found.map(({ knownProblemId }) => knownProblemId)).toEqual(["problem-1", null]);
  });

  it("keeps ratings from 1 to 10, and what matters most when there is too much", () => {
    const many = Array.from({ length: 20 }, (_, index) => ({
      ...judged,
      title: `Problem ${index}`,
      impact: index === 19 ? 40 : 4.4,
      ease: 0,
    }));
    const found = toUxAuditFindings(many, captures);
    expect(found).toHaveLength(12);
    expect(found[0]).toMatchObject({ title: "Problem 19", impact: 10, ease: 1 });
    expect(found[1]?.impact).toBe(4);
  });
});
