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
  buildLoopsEmailSourcePath,
  isLoopsLanguageCodeMismatch,
  isLoopsLocaleCopyName,
  loopsEmailCopyName,
  toLoopsLanguageCode,
} from "./html-envelope";

describe("loops paths and locale copies", () => {
  it("builds stable source paths per resource kind", () => {
    const first = buildLoopsEmailSourcePath({
      kind: "transactional",
      id: "abc",
      name: "Welcome",
    });
    const second = buildLoopsEmailSourcePath({
      kind: "transactional",
      id: "abc",
      name: "Renamed",
    });

    expect(first.startsWith("loops/transactional/welcome-")).toBe(true);
    // The token suffix is stable per id, matching the Braze path convention.
    expect(first.slice(-13)).toBe(second.slice(-13));
    expect(buildLoopsEmailSourcePath({ kind: "campaign", id: "abc", name: "Welcome" })).toContain(
      "loops/campaigns/",
    );
    expect(
      buildLoopsEmailSourcePath({
        kind: "workflow",
        id: "email-1",
        name: "Step",
        parentSlug: "Onboarding",
      }),
    ).toContain("loops/workflows/onboarding/");
  });

  it("names locale copies like the Loops dashboard convention", () => {
    expect(loopsEmailCopyName("Welcome", "fr")).toBe("Welcome [fr]");
    expect(isLoopsLocaleCopyName("Welcome [fr]")).toBe(true);
    expect(isLoopsLocaleCopyName("Welcome [es-419]")).toBe(true);
    expect(isLoopsLocaleCopyName("Welcome [fil-PH]")).toBe(true);
    expect(isLoopsLocaleCopyName("Welcome")).toBe(false);
    expect(isLoopsLocaleCopyName("Promo [Q4]")).toBe(false);
    expect(isLoopsLocaleCopyName("Promo [VIP]")).toBe(false);
    expect(isLoopsLocaleCopyName("Promo [draft]")).toBe(false);
  });

  it("maps project locales to ISO 639-1 language codes", () => {
    expect(toLoopsLanguageCode("fr")).toBe("fr");
    expect(toLoopsLanguageCode("fr-FR")).toBe("fr");
    expect(toLoopsLanguageCode("pt-BR")).toBe("pt");
    expect(toLoopsLanguageCode("pt_br")).toBe("pt");
    expect(toLoopsLanguageCode("zh-CN")).toBe("zh");
    expect(toLoopsLanguageCode("zh-TW")).toBe("zh");
    expect(toLoopsLanguageCode("zh_Hant")).toBe("zh");
    // Filipino is not Finnish.
    expect(toLoopsLanguageCode("fil-PH")).toBeNull();
    expect(toLoopsLanguageCode("")).toBeNull();
  });

  it("detects a missing or mismatched stored language label", () => {
    expect(isLoopsLanguageCodeMismatch("zh", "zh")).toBe(false);
    expect(isLoopsLanguageCodeMismatch("ZH", "zh")).toBe(false);
    // The reported bug: pushed zh-CN still shows EN in the dashboard picker.
    expect(isLoopsLanguageCodeMismatch("en", "zh")).toBe(true);
    expect(isLoopsLanguageCodeMismatch(undefined, "zh")).toBe(true);
    expect(isLoopsLanguageCodeMismatch(null, "zh")).toBe(true);
  });
});
