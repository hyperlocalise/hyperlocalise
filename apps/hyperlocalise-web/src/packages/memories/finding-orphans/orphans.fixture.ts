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
import { memoryEntryFixture } from "@/packages/memories/describing-entries/memory-entry.fixture";

import type { Orphan, OrphanCount } from "./orphans";

const orphan = (
  id: string,
  sourceText: string,
  targetText: string,
  rest: Partial<Omit<Orphan, "entry">> & { targetLocale?: string; sourceLocale?: string } = {},
): Orphan => {
  const { targetLocale = "de-DE", sourceLocale = "en-US", ...details } = rest;
  return {
    entry: {
      ...memoryEntryFixture,
      id,
      sourceText,
      targetText,
      sourceLocale,
      targetLocale,
      provenance: "approved_job",
    },
    projectName: "Mobile app",
    currentSourceText: null,
    lastSuggestedAt: null,
    ...details,
  };
};

export const orphanCounts: OrphanCount[] = [
  { reason: "projectDeleted", targetLocale: "de-DE", entries: 214 },
  { reason: "textRemoved", targetLocale: "de-DE", entries: 3 },
  { reason: "textRemoved", targetLocale: "fr-FR", entries: 1 },
  { reason: "textChanged", targetLocale: "de-DE", entries: 2 },
];

export const removedOrphans: Orphan[] = [
  orphan("fax", "Send us a fax", "Senden Sie uns ein Fax", {
    lastSuggestedAt: "2026-12-28T09:30:00.000Z",
  }),
  orphan("beta", "Join the beta", "An der Beta teilnehmen"),
  orphan("seats", "{count} seats left", "Noch {count} Plätze frei", { projectName: "Website" }),
  orphan("fax-fr", "Send us a fax", "Envoyez-nous un fax", { targetLocale: "fr-FR" }),
];

export const changedOrphans: Orphan[] = [
  orphan("cart", "Your cart is empty", "Ihr Warenkorb ist leer", {
    currentSourceText: "Your cart is empty right now",
    lastSuggestedAt: "2026-12-29T09:30:00.000Z",
  }),
  orphan("hello", "Hi there", "Hallo", { currentSourceText: "Welcome to your workspace" }),
];

const LONG =
  "By continuing you confirm that you have read the terms of service, the privacy policy and the acceptable use policy, and that you may accept them for everyone in <b>{organizationName}</b>, including people who join later. ";

/** Long, unbroken, right-to-left, one-letter and multi-line texts, and a project with a long name. */
export const worstCaseOrphans: Orphan[] = [
  orphan("long", LONG.repeat(3), LONG.repeat(4), {
    projectName: "Customer portal and self-service onboarding for enterprise resellers in EMEA",
    currentSourceText: LONG.repeat(3).replace("terms of service", "terms of use"),
    lastSuggestedAt: "2025-01-02T09:30:00.000Z",
  }),
  orphan(
    "unbroken",
    "https://example.com/a/very/long/path/without/any/space/in/it/whatsoever?with=parameters&and=more",
    "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft".repeat(2),
    { currentSourceText: "x", targetLocale: "sr-Latn-RS" },
  ),
  orphan("letter", "A", "Ä", { projectName: "Q", currentSourceText: "B" }),
  orphan("arabic", "Settings", "الإعدادات", {
    targetLocale: "ar-EG",
    currentSourceText: "Preferences",
  }),
  orphan("lines", "One\nTwo\nThree\nFour\nFive", "Eins\nZwei\nDrei\nVier\nFünf", {
    projectName: null,
  }),
  orphan("emoji", "👩🏽‍💻🚀", "👩🏽‍💻🚀", { currentSourceText: "👩🏽‍💻🚀🎉" }),
];
