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
import type { GlossaryConceptAuthor, GlossaryConceptSummary } from "./glossary-concept";

export const conceptLanguagesFixture = [
  { locale: "en-US", name: "English (United States)", isSource: true },
  { locale: "fr-FR", name: "French (France)", isSource: false },
  { locale: "de-DE", name: "German (Germany)", isSource: false },
];

export const conceptAuthorsFixture: GlossaryConceptAuthor[] = [
  { userId: "user-1", displayName: "Ada Lovelace" },
  { userId: "user-2", displayName: "Grace Hopper" },
];

export const conceptsFixture: GlossaryConceptSummary[] = [
  {
    id: "concept-1",
    primaryTerm: "Sign in",
    definition: "Open an account with a name and a password.",
    reviewStatus: "approved",
    termCount: 4,
    updatedAt: "2026-06-05T09:30:00.000Z",
    terms: [
      { id: "1-en", locale: "en-US", term: "Sign in", status: "preferred", forbidden: false },
      { id: "1-en-2", locale: "en-US", term: "Log in", status: "not recommended", forbidden: true },
      { id: "1-fr", locale: "fr-FR", term: "Se connecter", status: "preferred", forbidden: false },
      { id: "1-de", locale: "de-DE", term: "Anmelden", status: "admitted", forbidden: false },
    ],
  },
  {
    id: "concept-2",
    primaryTerm: "Shopping cart",
    definition: "",
    reviewStatus: "proposed",
    termCount: 2,
    updatedAt: "2026-05-12T14:00:00.000Z",
    terms: [
      { id: "2-en", locale: "en-US", term: "Shopping cart", status: "preferred", forbidden: false },
      { id: "2-fr", locale: "fr-FR", term: "Panier", status: "draft", forbidden: false },
    ],
  },
];
