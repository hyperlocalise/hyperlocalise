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

import { isErr, isOk } from "@/lib/primitives/result/results";

import {
  resolveProjectTargetLocale,
  validateJobLocalesAgainstProject,
} from "./project-job-locales";

describe("validateJobLocalesAgainstProject", () => {
  it("accepts canonical native job locales within project scope", () => {
    const result = validateJobLocalesAgainstProject(
      {
        source: "native",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "de-DE"],
      },
      { sourceLocale: "en-us", targetLocales: ["fr-fr"] },
    );

    expect(isOk(result)).toBe(true);
  });

  it("rejects native job target outside project scope", () => {
    const result = validateJobLocalesAgainstProject(
      {
        source: "native",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      },
      { sourceLocale: "en-US", targetLocales: ["ja-JP"] },
    );

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe("job_target_locale_not_in_project");
    }
  });

  it("uses exact provider locale IDs for external TMS projects", () => {
    const valid = validateJobLocalesAgainstProject(
      {
        source: "external_tms",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      },
      { sourceLocale: "en-US", targetLocales: ["fr-FR"] },
    );

    expect(isOk(valid)).toBe(true);

    const mismatch = validateJobLocalesAgainstProject(
      {
        source: "external_tms",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      },
      { sourceLocale: "en", targetLocales: ["fr-FR"] },
    );

    expect(isErr(mismatch)).toBe(true);
  });
});

describe("resolveProjectTargetLocale", () => {
  const native = { source: "native" as const, sourceLocale: "en", targetLocales: ["pt-BR", "fr"] };

  it("returns the project's spelling for case and separator variants", () => {
    expect(resolveProjectTargetLocale(native, "pt-BR")).toBe("pt-BR");
    expect(resolveProjectTargetLocale(native, "pt-br")).toBe("pt-BR");
    expect(resolveProjectTargetLocale(native, "pt_BR")).toBe("pt-BR");
    expect(resolveProjectTargetLocale(native, " FR ")).toBe("fr");
  });

  it("refuses locales that are not project targets", () => {
    expect(resolveProjectTargetLocale(native, "de")).toBeNull();
    expect(resolveProjectTargetLocale(native, "en")).toBeNull();
    expect(resolveProjectTargetLocale(native, "pt")).toBeNull();
    expect(resolveProjectTargetLocale(native, "not a locale")).toBeNull();
    expect(resolveProjectTargetLocale(native, "")).toBeNull();
  });

  it("accepts any valid locale when a native project has no targets", () => {
    const open = { source: "native" as const, sourceLocale: "en", targetLocales: [] };
    expect(resolveProjectTargetLocale(open, "pt_br")).toBe("pt-BR");
    expect(resolveProjectTargetLocale(open, "not a locale")).toBeNull();
  });

  it("matches external TMS provider locales without inventing new ones", () => {
    const external = {
      source: "external_tms" as const,
      sourceLocale: "en",
      targetLocales: ["es-ES"],
    };
    expect(resolveProjectTargetLocale(external, "es-es")).toBe("es-ES");
    expect(resolveProjectTargetLocale({ ...external, targetLocales: [] }, "es-ES")).toBeNull();
  });
});
