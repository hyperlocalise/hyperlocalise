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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  validateSegment: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/lib/log", () => ({ createLogger: () => mocks.logger }));
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ qaReport: { validateSegment: mocks.validateSegment } }),
}));

import { LaraClient } from "@/lib/providers/lara/lara-client";
import type { LaraEngineId } from "@/lib/providers/lara/lara-engines";
import {
  startLaraServer,
  writeLaraError,
  writeTranslations,
  writeReasoningFallback,
} from "@/lib/providers/lara/lara-server.fixture";

import type { StringTranslationGeneratorInput } from "./domain";
import { laraBackend } from "./lara-string-translation";
import { MachineTranslationStringEngine } from "./machine-translation-string-engine";

let server: Awaited<ReturnType<typeof startLaraServer>>;

function translate(
  jobInput: Partial<StringTranslationGeneratorInput["jobInput"]>,
  rest: Partial<StringTranslationGeneratorInput> = {},
  engineId: LaraEngineId = "lara",
) {
  const client = new LaraClient({ ...server.options, sleep: async () => undefined });
  return new MachineTranslationStringEngine(laraBackend(client, engineId)).translate({
    projectName: "Shop",
    projectTranslationContext: "",
    jobInput: {
      sourceText: "Hello {name} 👋",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
      ...jobInput,
    },
    ...rest,
  });
}

beforeEach(async () => {
  mocks.validateSegment.mockReset().mockResolvedValue({ checks: [] });
  server = await startLaraServer();
});
afterEach(() => server.close());

describe("MachineTranslationStringEngine on Lara", () => {
  it("fails and never counts the languages Lara Think could not reason about", async () => {
    server.translate = (body, response) =>
      body.target === "de-DE" && writeReasoningFallback(response, ["Hallo {name} 👋"]);
    const result = await translate({}, {}, "lara-think-low");

    expect(server.requests.every(({ body }) => body.effort === "low")).toBe(true);
    expect(result.translations.map(({ locale }) => locale)).toEqual(["fr-FR"]);
    expect(result.failures).toEqual([{ locale: "de-DE", cause: "model_error" }]);
    expect(result.laraCharacters).toEqual({ "lara-think-low": { "fr-FR": 14 } });
  });

  it("makes one request per language and counts the characters sent for each", async () => {
    await expect(translate({ targetLocales: ["fr-FR", "de-DE", "fr-FR"] })).resolves.toEqual({
      translations: [
        { locale: "fr-FR", text: "Hello {name} 👋 [fr-FR]" },
        { locale: "de-DE", text: "Hello {name} 👋 [de-DE]" },
      ],
      laraCharacters: { lara: { "fr-FR": 14, "de-DE": 14 } },
    });
    expect(server.requests.map(({ body }) => body.target).sort()).toEqual(["de-DE", "fr-FR"]);
  });

  it("fails only the language that is unsupported, without a request for it", async () => {
    const result = await translate({ targetLocales: ["fr-FR", "tlh"] });
    expect(result.translations.map(({ locale }) => locale)).toEqual(["fr-FR"]);
    expect(result.failures).toEqual([{ locale: "tlh", cause: "model_language_unsupported" }]);
    expect(result.laraCharacters).toEqual({ lara: { "fr-FR": 14 } });
    expect(server.requests).toHaveLength(1);
  });

  it("keeps the caller's locale when Lara names the language otherwise", async () => {
    const result = await translate({ targetLocales: ["zh-Hant"] });
    expect(result.translations[0]!.locale).toBe("zh-Hant");
    expect(server.requests[0]!.body.target).toBe("zh-TW");
  });

  it("rejects a translation over the maximum length, and asks once", async () => {
    server.translate = (body, response) => {
      writeTranslations(response, [
        body.target === "fr-FR" ? "Bonjour" : "Einen schönen guten Tag",
      ]);
      return true;
    };
    const result = await translate({ maxLength: 10 });
    expect(result.translations).toEqual([{ locale: "fr-FR", text: "Bonjour" }]);
    expect(result.failures).toEqual([{ locale: "de-DE", cause: "answer_rejected" }]);
    expect(server.requests).toHaveLength(2);
  });

  it("rejects a broken placeholder or message, including custom placeholders", async () => {
    mocks.validateSegment.mockImplementation(async ({ targetLocale }) => ({
      checks:
        targetLocale === "de-DE" ? [{ id: "icu", status: "fail", message: "broken ICU" }] : [],
    }));
    const fileSettings = { sourcePath: "en.json", placeholderPatterns: ["\\[\\[[A-Z]+\\]\\]"] };
    const result = await translate({}, { fileSettings });
    expect(result.failures).toEqual([{ locale: "de-DE", cause: "validation_failed" }]);
    expect(mocks.validateSegment).toHaveBeenCalledWith(
      expect.objectContaining(fileSettings),
      expect.anything(),
    );

    // Custom placeholders are checked even while go-svc is down.
    mocks.validateSegment.mockRejectedValue(new Error("down"));
    server.translate = (_body, response) => {
      writeTranslations(response, ["Bonjour"]);
      return true;
    };
    await expect(
      translate({ sourceText: "Hi [[NAME]]", targetLocales: ["fr-FR"] }, { fileSettings }),
    ).rejects.toMatchObject({ failures: [{ locale: "fr-FR", cause: "validation_failed" }] });
  });

  it("leaves the checks to a caller that runs its own", async () => {
    await translate({}, { checkedByCaller: true });
    expect(mocks.validateSegment).not.toHaveBeenCalled();
  });

  it("names a rate limit when no language worked", async () => {
    server.translate = (_body, response) => writeLaraError(response, 429);
    await expect(translate({})).rejects.toMatchObject({
      name: "MachineTranslationStringError",
      failures: [
        { locale: "fr-FR", cause: "model_rate_limited" },
        { locale: "de-DE", cause: "model_rate_limited" },
      ],
    });
  });

  it("alerts us when our key is refused", async () => {
    server.refuseKey = true;
    await expect(translate({ targetLocales: ["fr-FR"] })).rejects.toMatchObject({
      failures: [{ locale: "fr-FR", cause: "model_auth_failed" }],
    });
    expect(mocks.logger.error).toHaveBeenCalledWith(
      { code: "mt_auth_failed", statusCode: 401 },
      "Lara refused the managed access key",
    );
    expect(server.requests).toHaveLength(0);
  });
});
