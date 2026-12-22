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
import { randomInt, randomUUID } from "node:crypto";

import type { CrowdinMockProject } from "./crowdin-glossary-fixture";

export const CROWDIN_TARGET_LOCALE = "fr";

/**
 * A Crowdin project with a file in a folder and one at the root. The first file has a string for
 * each kind of save: one without a translation, one with a translation and one with an approved
 * translation.
 */
export function buildCrowdinProject() {
  const suffix = randomUUID().slice(0, 8);
  // Crowdin ids are positive integers.
  const base = randomInt(100_000, 900_000) * 100;
  const [folderId, appId, emailId] = [base + 1, base + 2, base + 3];
  const strings = {
    untranslated: { id: base + 11, fileId: appId, identifier: "cart.empty", text: "Empty cart" },
    translated: { id: base + 12, fileId: appId, identifier: "cart.pay", text: "Pay now" },
    approved: { id: base + 13, fileId: appId, identifier: "cart.back", text: "Go back" },
    email: { id: base + 14, fileId: emailId, identifier: "email.hello", text: "Hello there" },
  };
  const translated = {
    id: base + 21,
    stringId: strings.translated.id,
    languageId: CROWDIN_TARGET_LOCALE,
    text: "Payer maintenant",
  };
  const approved = {
    id: base + 22,
    stringId: strings.approved.id,
    languageId: CROWDIN_TARGET_LOCALE,
    text: "Retour",
  };

  const project = {
    id: base,
    name: `Crowdin storefront ${suffix}`,
    sourceLanguageId: "en",
    targetLanguageIds: ["de", CROWDIN_TARGET_LOCALE],
    directories: [{ id: folderId, name: "locales" }],
    files: [
      { id: appId, name: "app.json", directoryId: folderId },
      { id: emailId, name: "email.json" },
    ],
    strings: Object.values(strings),
    translations: [translated, approved],
    approvals: [{ id: base + 31, translationId: approved.id }],
  } satisfies CrowdinMockProject;

  return {
    project,
    strings,
    translated,
    approved,
    appPath: "locales/app.json",
    emailPath: "email.json",
    /** The app's id of the live project, as its links use it. */
    projectId: `ext:crowdin:${project.id}`,
  };
}
