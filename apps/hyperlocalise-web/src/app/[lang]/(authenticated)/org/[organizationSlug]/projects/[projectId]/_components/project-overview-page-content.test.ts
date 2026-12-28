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

import {
  projectOverviewLocaleProgressFixture,
  projectOverviewSourceChangesFixture,
} from "./project-overview.fixture";
import { untranslatedWords } from "./project-overview-languages-model";
import { languageRowAction } from "./project-overview-languages";
import { pickedTranslateTargets } from "./project-overview-page-content";

const locales = projectOverviewLocaleProgressFixture;

describe("pickedTranslateTargets", () => {
  it("keeps a picked language whose untranslated work is older than the changes", () => {
    const french = locales.find((row) => row.locale === "fr-FR")!;
    expect(
      pickedTranslateTargets(
        locales,
        projectOverviewSourceChangesFixture,
        new Set(["fr-FR", "de-DE"]),
      ).toSorted((left, right) => left.locale.localeCompare(right.locale)),
    ).toEqual([
      { locale: "de-DE", words: 24, changesOnly: true },
      { locale: "fr-FR", words: untranslatedWords(french) },
    ]);
  });

  it("translates the whole project in every picked language without changes", () => {
    const targets = pickedTranslateTargets(locales, null, new Set(["de-DE"]));
    expect(targets).toHaveLength(1);
    expect(targets[0]).not.toHaveProperty("changesOnly");
  });
});

describe("languageRowAction", () => {
  it("offers the editor instead of AI where AI is switched off", () => {
    const status = { kind: "not-started" } as const;
    expect(languageRowAction(status, "de-DE", "edit").kind).toBe("translate");
    expect(languageRowAction(status, "de-DE", "no-ai").kind).toBe("open-editor");
  });
});
