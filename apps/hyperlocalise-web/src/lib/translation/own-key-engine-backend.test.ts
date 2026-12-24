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

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({
    qaReport: { validateSegment: vi.fn(async () => ({ checks: [] })) },
  }),
}));

import { MachineTranslationError } from "@/lib/providers/machine-translation/machine-translation-error";

import { MachineTranslationStringEngine } from "./machine-translation-string-engine";
import { ownKeyEngineBackend } from "./own-key-engine-backend";

const client = { provider: "deepl" as const, translate: vi.fn(), languages: vi.fn() };

const translate = (targetLocales: string[]) =>
  new MachineTranslationStringEngine(ownKeyEngineBackend(client)).translate({
    projectName: "Shop",
    projectTranslationContext: "",
    jobInput: { sourceText: "Hello", sourceLocale: "en-US", targetLocales },
  });

beforeEach(() => {
  client.translate.mockReset().mockResolvedValue("Olá");
  client.languages.mockReset().mockResolvedValue({ sources: ["EN"], targets: ["PT-PT", "FR"] });
});

describe("MachineTranslationStringEngine on the workspace's key", () => {
  it("asks for the variant and fails only the language the engine lacks", async () => {
    await expect(translate(["pt-PT", "xh"])).resolves.toMatchObject({
      translations: [{ locale: "pt-PT", text: "Olá" }],
      failures: [{ locale: "xh", cause: "model_language_unsupported" }],
    });
    expect(client.translate).toHaveBeenCalledExactlyOnceWith({
      text: "Hello",
      source: "EN",
      target: "PT-PT",
    });
  });

  it.each([
    ["mt_auth_failed", "provider_key_rejected"],
    ["mt_quota_exceeded", "provider_quota_exhausted"],
    ["mt_rate_limited", "model_rate_limited"],
  ] as const)("says what the workspace can fix after %s", async (code, cause) => {
    client.translate.mockRejectedValue(new MachineTranslationError(code, "refused"));
    await expect(translate(["fr"])).rejects.toMatchObject({
      failures: [{ locale: "fr", cause }],
    });
  });
});
