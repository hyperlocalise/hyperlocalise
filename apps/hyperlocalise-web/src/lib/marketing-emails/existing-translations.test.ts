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

import { decideExistingTranslationAction } from "./existing-translations";

describe("decideExistingTranslationAction", () => {
  const decide = (
    policy: "seed_empty" | "refresh_imported" | "overwrite_all",
    changes: Partial<Parameters<typeof decideExistingTranslationAction>[0]> = {},
  ) =>
    decideExistingTranslationAction({
      policy,
      hasExistingTranslation: true,
      importProvenanceOnly: true,
      importedHash: "old",
      incomingHash: "new",
      ...changes,
    });

  it("follows the policy when the text changed in Mailchimp", () => {
    expect(decide("seed_empty")).toBe("skip");
    expect(decide("seed_empty", { hasExistingTranslation: false })).toBe("import");
    expect(decide("refresh_imported")).toBe("import");
    expect(decide("refresh_imported", { importProvenanceOnly: false })).toBe("skip");
    expect(decide("overwrite_all", { importProvenanceOnly: false })).toBe("import");
  });

  it("never takes the same text over again", () => {
    expect(decide("refresh_imported", { importedHash: "new" })).toBe("skip");
    expect(decide("overwrite_all", { importedHash: "new" })).toBe("skip");
  });

  it("refreshes translations that were imported before their text was remembered", () => {
    expect(decide("refresh_imported", { importedHash: undefined })).toBe("import");
  });
});
