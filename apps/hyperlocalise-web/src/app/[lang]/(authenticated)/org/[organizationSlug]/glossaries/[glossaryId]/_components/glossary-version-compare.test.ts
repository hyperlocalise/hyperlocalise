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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import type { GlossaryConceptSnapshot } from "@/lib/go-svc/go-svc-client.types";

import { compareGlossaryVersions } from "./glossary-version-compare";

const intl = createIntl({ locale: "en", messages: {} });

function snapshot(
  definition: string,
  terms: { id: string; locale: string; term: string; status: string }[],
) {
  return {
    concept: { primaryTerm: "Parcel", definition },
    terms,
  } as unknown as GlossaryConceptSnapshot;
}

describe("compareGlossaryVersions", () => {
  it("marks changed fields, and shows added and removed terms on one side", () => {
    const german = { id: "de", locale: "de-DE", term: "Paket", status: "draft" };
    const rows = compareGlossaryVersions(
      snapshot("A box", [german, { id: "fr", locale: "fr-FR", term: "Colis", status: "draft" }]),
      snapshot("A box that ships", [
        { ...german, status: "preferred" },
        { id: "es", locale: "es-ES", term: "Paquete", status: "draft" },
      ]),
      intl,
    );
    const row = (key: string) => rows.find((candidate) => candidate.key === key);

    expect(row("primaryTerm")?.changed).toBe(false);
    expect(row("definition")).toMatchObject({
      before: "A box",
      after: "A box that ships",
      changed: true,
    });
    expect(row("de-term")?.changed).toBe(false);
    expect(row("de-status")?.changed).toBe(true);
    expect(row("fr-term")).toMatchObject({ before: "Colis", after: null });
    expect(row("es-term")).toMatchObject({ before: null, after: "Paquete" });
    expect(row("fr-status")).toBeUndefined();
  });

  it("shows a deleted concept as missing on one side", () => {
    const deleted = { concept: null, terms: [] } as unknown as GlossaryConceptSnapshot;
    const term = { id: "de", locale: "de-DE", term: "Paket", status: "draft" };
    const rows = compareGlossaryVersions(snapshot("A box", [term]), deleted, intl);
    expect(rows.find((row) => row.key === "definition")).toMatchObject({
      before: "A box",
      after: null,
      changed: true,
    });
    expect(rows.find((row) => row.key === "de-term")).toMatchObject({
      before: "Paket",
      after: null,
    });
    expect(
      compareGlossaryVersions(deleted, deleted, intl).every((candidate) => !candidate.changed),
    ).toBe(true);
  });

  it("shows a term that moved to another language", () => {
    const term = { id: "t", locale: "fr-FR", term: "Menu", status: "preferred" };
    const rows = compareGlossaryVersions(
      snapshot("A list", [term]),
      snapshot("A list", [{ ...term, locale: "de-DE" }]),
      intl,
    );
    expect(rows.filter((row) => row.changed)).toEqual([
      expect.objectContaining({
        key: "t-locale",
        before: "French (France)",
        after: "German (Germany)",
      }),
    ]);
    expect(rows.find((row) => row.key === "t-term")?.label).toBe(
      "French (France) → German (Germany)",
    );
  });
});
