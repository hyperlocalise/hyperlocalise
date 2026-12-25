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
  isFileTranslationPipelineFormat,
  pipelineLocaleModels,
} from "./file-translation-pipeline-plan";

describe("file translation pipeline formats", () => {
  it("takes key-value formats and leaves documents, Office files and media to the sandbox", () => {
    expect(isFileTranslationPipelineFormat("json")).toBe(true);
    expect(isFileTranslationPipelineFormat("xliff")).toBe(true);
    for (const format of ["markdown", "html", "docx", "xlsx", "pdf", "png", "mp4"]) {
      expect(isFileTranslationPipelineFormat(format)).toBe(false);
    }
  });
});

describe("pipelineLocaleModels", () => {
  const sonnet = { managed: true, provider: "anthropic", model: "claude-sonnet-4-6" } as const;

  it("names the model of each language that is not on the default", () => {
    expect(
      pipelineLocaleModels([
        { locales: ["fr-FR"], credential: null },
        { locales: ["ja-JP", "ko-KR"], credential: sonnet },
      ]),
    ).toEqual({
      "ja-JP": "anthropic/claude-sonnet-4.6",
      "ko-KR": "anthropic/claude-sonnet-4.6",
    });
  });

  it("refuses a job with a language on an own key or on Lara", () => {
    const own = { provider: "anthropic", model: "claude-sonnet-4-6", apiKey: "key" } as const;
    const lara = { managed: true, provider: "lara", engineId: "lara" } as const;
    for (const credential of [own, lara]) {
      expect(
        pipelineLocaleModels([
          { locales: ["ja-JP"], credential: sonnet },
          { locales: ["de-DE"], credential },
        ]),
      ).toBeNull();
    }
  });
});
