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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const saveTranslationsMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ tms: { saveTranslations: saveTranslationsMock } }),
}));

import { smartlingTmsProvider } from "./smartling-provider";

function push(
  translations: Parameters<typeof smartlingTmsProvider.pushTranslations>[0]["translations"],
) {
  return smartlingTmsProvider.pushTranslations({
    organizationId: "org_1",
    projectId: "proj_1",
    externalProjectId: "proj-1",
    externalJobId: "job-1",
    credential: { id: "cred_1" } as never,
    project: {} as never,
    secretMaterial: "user:secret:acct-1",
    translations,
  });
}

describe("smartlingTmsProvider.pushTranslations", () => {
  beforeEach(() => {
    saveTranslationsMock.mockReset().mockResolvedValue({ failures: [] });
  });

  it("saves each file and locale once, and leaves the job's authorization alone", async () => {
    const result = await push([
      { locale: "fr-FR", text: "Bonjour", externalStringId: "hash-1", fileId: "app.json" },
      { locale: "fr-FR", text: "Salut", externalStringId: "hash-2", fileId: "app.json" },
      { locale: "de-DE", text: "Hallo", externalStringId: "hash-1", fileId: "app.json" },
    ]);

    expect(saveTranslationsMock.mock.calls.map(([request]) => request)).toEqual([
      expect.objectContaining({
        providerKind: "smartling",
        organizationId: "org_1",
        credentialId: "cred_1",
        externalProjectId: "proj-1",
        externalFileId: "app.json",
        targetLocale: "fr-FR",
        translations: [
          { externalStringId: "hash-1", text: "Bonjour" },
          { externalStringId: "hash-2", text: "Salut" },
        ],
      }),
      expect.objectContaining({ targetLocale: "de-DE" }),
    ]);
    expect(result).toMatchObject({ uploaded: 3, failed: 0, failures: [] });
    expect(result.asyncOperations.map((operation) => operation.type)).toEqual([
      "smartling_import_translations",
      "smartling_import_translations",
    ]);
  });

  it("reports the translations Smartling did not take", async () => {
    saveTranslationsMock
      .mockResolvedValueOnce({
        failures: [{ externalStringId: "hash-2", message: "Placeholder is missing" }],
      })
      .mockRejectedValueOnce(new Error("Could not reach Smartling"));

    const result = await push([
      { locale: "fr-FR", text: "Bonjour", externalStringId: "hash-1", fileId: "app.json" },
      { locale: "fr-FR", text: "Salut", externalStringId: "hash-2", fileId: "app.json" },
      { locale: "de-DE", text: "Hallo", externalStringId: "hash-1", fileId: "app.json" },
    ]);

    expect(result).toMatchObject({
      uploaded: 1,
      failed: 2,
      failures: [
        { locale: "fr-FR", fileId: "app.json", message: "Placeholder is missing" },
        { locale: "de-DE", fileId: "app.json", message: "Could not reach Smartling" },
      ],
    });
  });

  it("rejects translations it can't place instead of sending them", async () => {
    const result = await push([
      { locale: "fr-FR", text: "   ", externalStringId: "hash-1", fileId: "app.json" },
      { locale: "fr-FR", text: "Bonjour", externalStringId: "hash-1" },
    ]);

    expect(result).toMatchObject({ uploaded: 0, failed: 2 });
    expect(result.failures.map((failure) => failure.message)).toEqual([
      "smartling_translation_missing_text",
      "smartling_translation_missing_file",
    ]);
    expect(saveTranslationsMock).not.toHaveBeenCalled();
  });
});
