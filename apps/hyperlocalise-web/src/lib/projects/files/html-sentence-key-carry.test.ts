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

import { applyHtmlIngestTranslations, extractHtmlIngestEntries } from "./html-ingest-entries";
import { planHtmlSentenceKeyCarry, type StoredHtmlTranslation } from "./html-sentence-key-carry";

const html =
  "<p>Follow a <b>top trader</b> and copy every trade <a>automatically</a>.</p><p>Second line</p>";

function row(
  key: string,
  text: string,
  overrides: Partial<StoredHtmlTranslation> = {},
): StoredHtmlTranslation {
  return { key, text, targetLocale: "fr", status: "approved", origin: "machine", ...overrides };
}

const splitRows = [
  row("html.p", "Suivez un "),
  row("html.p.b", "trader de haut niveau"),
  row("html.p.2", " et copiez chaque trade "),
  row("html.p.a", "automatiquement"),
  row("html.p.3", "Deuxième ligne"),
];

describe("planHtmlSentenceKeyCarry", () => {
  it("rebuilds each sentence from its split pieces and sends it to review", () => {
    const plan = planHtmlSentenceKeyCarry(html, splitRows);

    expect(plan.map((carry) => carry.key).sort()).toEqual(["html.p", "html.p.2"]);
    for (const carry of plan) {
      expect(carry).toMatchObject({
        targetLocale: "fr",
        status: "needs_review",
        origin: "machine",
      });
    }
    const values = Object.fromEntries(plan.map((carry) => [carry.key, carry.text]));
    expect(applyHtmlIngestTranslations(html, values, { sentences: true })).toBe(
      "<p>Suivez un <b>trader de haut niveau</b> et copiez chaque trade <a>automatiquement</a>.</p><p>Deuxième ligne</p>",
    );
  });

  it("skips a sentence with a rejected or missing piece and keeps drafts as drafts", () => {
    const plan = planHtmlSentenceKeyCarry(html, [
      row("html.p", "Suivez un "),
      row("html.p.b", "trader", { status: "rejected" }),
      row("html.p.2", " et copiez chaque trade "),
      row("html.p.a", "automatiquement"),
      row("html.p.3", "Deuxième ligne", { status: "draft", origin: "human" }),
    ]);

    expect(plan).toEqual([
      {
        key: "html.p.2",
        targetLocale: "fr",
        text: "Deuxième ligne",
        status: "draft",
        origin: "human",
      },
    ]);
  });

  it("marks mixed origins unknown and plans each locale on its own", () => {
    const plan = planHtmlSentenceKeyCarry(html, [
      ...splitRows.map((stored, index) =>
        index === 1 ? { ...stored, origin: "human" as const } : stored,
      ),
      row("html.p", "Folge einem ", { targetLocale: "de" }),
    ]);

    expect(plan.find((carry) => carry.key === "html.p")?.origin).toBe("unknown");
    // German has only one piece, so nothing to carry there.
    expect(plan.every((carry) => carry.targetLocale === "fr")).toBe(true);
  });

  it("leaves translations that already use sentence keys alone", () => {
    const sentences = extractHtmlIngestEntries(html, { sentences: true });
    const stored = Object.entries(sentences).map(([key, text]) => row(key, text));
    expect(planHtmlSentenceKeyCarry(html, stored)).toEqual([]);
  });
});
