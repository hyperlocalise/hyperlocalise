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
import { memoryEntryFixture } from "../describing-entries/memory-entry.fixture";
import type { DifferingSummary, DifferingText, DifferingTranslation } from "./differing-texts";

type Draft = [
  text: string,
  status: "approved" | "pending",
  provenance: string,
  suggested: number,
  by?: string,
];

function differingText(
  id: string,
  sourceText: string,
  targetLocale: string,
  key: string,
  drafts: Draft[],
): DifferingText {
  return {
    id,
    sourceLocale: "en-US",
    targetLocale,
    sourceText,
    revision: `${id}-1`,
    translations: drafts.map(
      (
        [targetText, reviewStatus, provenance, suggestedCount, by],
        index,
      ): DifferingTranslation => ({
        entry: {
          ...memoryEntryFixture,
          id: `${id}-${index + 1}`,
          sourceText,
          targetText,
          targetLocale,
          provenance,
          reviewStatus,
          updatedAt: `2026-${String(11 - index).padStart(2, "0")}-14T09:30:00.000Z`,
          externalKey: index === 0 ? key : `${key}_${index + 1}`,
        },
        entryCount: 1,
        suggestedCount,
        createdByName: by ?? null,
      }),
    ),
  };
}

/** Two approved translations: people have to say whether they mean different things. */
export const openText = differingText("open", "Open", "de-DE", "files.open", [
  ["Öffnen", "approved", "manual", 128, "Ana Weber"],
  ["Offen", "approved", "sync", 41],
]);

/** One approved translation, which is chosen already. */
export const saveText = differingText(
  "save",
  "Save your changes before you leave.",
  "de-DE",
  "editor.leave",
  [
    ["Speichere deine Änderungen, bevor du gehst.", "approved", "manual", 12, "Ana Weber"],
    ["Speichern Sie Ihre Änderungen, bevor Sie gehen.", "pending", "file_job", 0],
    ["Speichere deine Änderungen, bevor du die Seite verlässt.", "pending", "file_job", 3],
  ],
);

/** Nobody approved a translation. */
export const checkoutText = differingText("checkout", "Check out", "fr-FR", "cart.checkout", [
  ["Payer", "pending", "file_job", 7],
  ["Passer la commande", "pending", "import", 2],
]);

export const differingTexts: DifferingText[] = [openText, saveText, checkoutText];

export const differingSummary: DifferingSummary = {
  texts: 3,
  draftTexts: 1,
  drafts: 2,
  languages: [
    { targetLocale: "de-DE", texts: 2 },
    { targetLocale: "fr-FR", texts: 1 },
  ],
};

const LONG_SOURCE =
  "By continuing you confirm that {companyName} may process the details you entered for {count, plural, one {# order} other {# orders}}, share them with <a>our delivery partners</a>, and keep them for as long as the law of your country asks for.\n\nRead more at https://help.northwind-industries-holdings.example.com/en/articles/privacy/how-we-handle-delivery-details-2026.";

/** What real memories hold: legal texts, seven translations, keys without a break, right to left. */
export const worstCaseTexts: DifferingText[] = [
  differingText(
    "legal",
    LONG_SOURCE,
    "de-DE",
    "checkout.confirmation.legal.privacyNoticeWithDeliveryPartnersAndRetentionPeriodForReturningCustomers",
    [
      [
        "Mit dem Fortfahren bestätigen Sie, dass {companyName} die von Ihnen eingegebenen Daten für {count, plural, one {# Bestellung} other {# Bestellungen}} verarbeiten, an <a>unsere Lieferpartner</a> weitergeben und so lange aufbewahren darf, wie es das Recht Ihres Landes verlangt.\n\nMehr unter https://help.northwind-industries-holdings.example.com/de/articles/privacy/how-we-handle-delivery-details-2026.",
        "approved",
        "approved_job",
        1284067,
        "Aleksandra Wiśniewska-Kowalczyk van den Berg",
      ],
      ["Rechtsschutzversicherungsgesellschaften", "pending", "import", 1],
    ],
  ),
  // Only spaces and capitals tell these apart.
  differingText("save-as", "Save as", "de-DE", "s", [
    ["Speichern unter", "approved", "manual", 1, "Jo"],
    ["Speichern unter ", "approved", "import", 0],
    ["Speichern  unter", "approved", "sync", 0],
    ["speichern unter", "approved", "file_job", 0],
    ["Speichern als", "pending", "file_job", 0],
    ["Sichern unter", "pending", "file_job", 0],
    ["Sichern als", "pending", "file_job", 0],
  ]),
  differingText("rtl", "Welcome back, {name}! 👋🏽", "ar-SA", "home.welcome", [
    ["مرحبًا بعودتك يا {name}! 👋🏽", "pending", "file_job", 2],
    ["أهلًا بك مجددًا، {name}!", "pending", "manual", 0],
  ]),
  differingText("cjk", "OK", "zh-Hant-HK", "ok", [
    ["確定", "approved", "manual", 3],
    ["好", "pending", "manual", 0],
  ]),
];
