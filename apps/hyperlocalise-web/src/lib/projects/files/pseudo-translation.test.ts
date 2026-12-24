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

import { defaultPseudoLocale, resolvePseudoLocale } from "./pseudo-translation";

describe("resolvePseudoLocale", () => {
  it("names the pseudo-locale after the source language, as the CLI does", () => {
    expect(defaultPseudoLocale("en-US")).toBe("en-XA");
    expect(defaultPseudoLocale("pt_BR")).toBe("pt-XA");
    expect(defaultPseudoLocale(null)).toBe("en-XA");
  });

  it("refuses a language the project has, however it is written", () => {
    const project = { sourceLocale: "en-US", targetLocales: ["fr-FR", "en-XB"] };
    expect(resolvePseudoLocale(project)).toBe("en-XA");
    expect(resolvePseudoLocale(project, "qps-ploc")).toBe("qps-ploc");
    expect(resolvePseudoLocale(project, "fr_fr")).toBeNull();
    expect(resolvePseudoLocale(project, "EN-us")).toBeNull();
    expect(resolvePseudoLocale({ ...project, targetLocales: ["en-XA"] })).toBeNull();
  });
});
