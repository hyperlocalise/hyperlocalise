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
  createJobBodySchema,
  isWithinOverviewTriageLookback,
  openJobStatusValues,
  overviewTriageLookbackCutoff,
  overviewTriageLookbackDays,
  targetLocaleLimitMessage,
  updateJobBodySchema,
} from "./job.schema";

describe("overview triage lookback", () => {
  const now = new Date("2026-08-28T12:00:00.000Z");
  const nowMs = now.getTime();

  it("uses a 7-day window", () => {
    expect(overviewTriageLookbackDays).toBe(7);
    expect(overviewTriageLookbackCutoff(now).toISOString()).toBe("2026-08-21T12:00:00.000Z");
  });

  it("includes jobs updated at the cutoff and excludes older ones", () => {
    expect(isWithinOverviewTriageLookback("2026-08-21T12:00:00.000Z", nowMs)).toBe(true);
    expect(isWithinOverviewTriageLookback("2026-08-21T11:59:59.999Z", nowMs)).toBe(false);
    expect(isWithinOverviewTriageLookback("not-a-date", nowMs)).toBe(false);
  });
});

describe("createJobBodySchema kind and description", () => {
  const fileBase = {
    type: "file" as const,
    fileInput: {
      sourceFileId: "file_abc",
      fileFormat: "json" as const,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    },
  };

  it("accepts proofread kind and optional description", () => {
    const parsed = createJobBodySchema.safeParse({
      ...fileBase,
      kind: "proofread",
      description: "Keep brand names.",
      title: "Proofread UI",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.kind).toBe("proofread");
      expect(parsed.data.description).toBe("Keep brand names.");
    }
  });

  it("rejects unknown kind and oversized description", () => {
    expect(
      createJobBodySchema.safeParse({
        ...fileBase,
        kind: "review",
      }).success,
    ).toBe(false);
    expect(
      createJobBodySchema.safeParse({
        ...fileBase,
        description: "a".repeat(20_001),
      }).success,
    ).toBe(false);
  });

  it("accepts CLI catalog file formats on file jobs", () => {
    for (const fileFormat of ["xml", "properties", "php", "ftl", "javascript", "liquid"] as const) {
      const parsed = createJobBodySchema.safeParse({
        ...fileBase,
        fileInput: {
          ...fileBase.fileInput,
          fileFormat,
        },
      });
      expect(parsed.success, fileFormat).toBe(true);
    }
  });

  it("normalizes and rejects native version branches on file jobs", () => {
    const accepted = createJobBodySchema.safeParse({
      ...fileBase,
      fileInput: {
        ...fileBase.fileInput,
        branch: " Feature-Checkout ",
      },
    });
    expect(accepted.success).toBe(true);
    if (accepted.success && accepted.data.type === "file") {
      expect(accepted.data.fileInput.branch).toBe("Feature-Checkout");
    }

    expect(
      createJobBodySchema.safeParse({
        ...fileBase,
        fileInput: { ...fileBase.fileInput, branch: "feature//checkout" },
      }).success,
    ).toBe(false);
    expect(
      createJobBodySchema.safeParse({
        ...fileBase,
        fileInput: { ...fileBase.fileInput, branch: "x".repeat(129) },
      }).success,
    ).toBe(false);
  });

  it("accepts ignoreTranslationMemory on file jobs", () => {
    const parsed = createJobBodySchema.safeParse({
      ...fileBase,
      fileInput: {
        ...fileBase.fileInput,
        ignoreTranslationMemory: true,
      },
    });
    expect(parsed.success).toBe(true);
    if (parsed.success && parsed.data.type === "file") {
      expect(parsed.data.fileInput.ignoreTranslationMemory).toBe(true);
    }
  });

  it("counts waiting_for_review as an open job status", () => {
    expect(openJobStatusValues).toContain("waiting_for_review");
  });
});

describe("updateJobBodySchema", () => {
  it("requires at least one mutable field", () => {
    expect(updateJobBodySchema.safeParse({}).success).toBe(false);
    expect(updateJobBodySchema.safeParse({ description: null }).success).toBe(true);
    expect(updateJobBodySchema.safeParse({ title: "Retitled" }).success).toBe(true);
    expect(updateJobBodySchema.safeParse({ dueAt: null }).success).toBe(true);
  });

  it("accepts an offset datetime and rejects a bare date or local string", () => {
    expect(updateJobBodySchema.safeParse({ dueAt: "2026-05-01T17:00:00.000Z" }).success).toBe(true);
    expect(updateJobBodySchema.safeParse({ dueAt: "2026-05-01T17:00:00+02:00" }).success).toBe(
      true,
    );
    expect(updateJobBodySchema.safeParse({ dueAt: "2026-05-01" }).success).toBe(false);
    expect(updateJobBodySchema.safeParse({ dueAt: "next Friday" }).success).toBe(false);
  });
});

describe("createJobBodySchema dueAt", () => {
  const stringBase = {
    type: "string" as const,
    stringInput: {
      sourceText: "Hello",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    },
  };

  it("accepts an offset datetime on create and rejects a date without a time", () => {
    const accepted = createJobBodySchema.safeParse({
      ...stringBase,
      dueAt: "2026-05-01T17:00:00.000Z",
    });
    expect(accepted.success).toBe(true);
    if (accepted.success) {
      expect(accepted.data.dueAt).toBe("2026-05-01T17:00:00.000Z");
    }
    expect(createJobBodySchema.safeParse({ ...stringBase, dueAt: "2026-05-01" }).success).toBe(
      false,
    );
  });
});

describe("target locale limit", () => {
  const fileBody = (count: number) => ({
    type: "file" as const,
    fileInput: {
      sourceFileId: "file_abc",
      fileFormat: "json" as const,
      sourceLocale: "en-US",
      targetLocales: Array.from({ length: count }, (_, index) => `x-${index}`),
    },
  });

  it("accepts 40 target locales", () => {
    expect(createJobBodySchema.safeParse(fileBody(40)).success).toBe(true);
  });

  it("names the limit when there are too many", () => {
    const parsed = createJobBodySchema.safeParse(fileBody(41));
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(targetLocaleLimitMessage(parsed.error)).toBe(
        "A job can have at most 40 target languages (got 41)",
      );
    }
  });

  it("has no limit message for other invalid bodies", () => {
    const parsed = createJobBodySchema.safeParse(fileBody(0));
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(targetLocaleLimitMessage(parsed.error)).toBeUndefined();
  });
});
