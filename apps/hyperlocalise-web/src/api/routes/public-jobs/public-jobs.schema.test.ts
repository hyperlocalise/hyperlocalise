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

import { createPublicJobBodySchema, hashPublicJobRequest } from "./public-jobs.schema";

const stringJob = {
  type: "string" as const,
  projectId: "project_123",
  stringInput: {
    sourceText: "Hello world",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
  },
};

function parsed(overrides: Record<string, unknown> = {}) {
  const result = createPublicJobBodySchema.safeParse({ ...stringJob, ...overrides });
  expect(result.success).toBe(true);
  if (!result.success) {
    throw new Error("expected a valid public job body");
  }
  return result.data;
}

describe("hashPublicJobRequest", () => {
  it("treats owner email case as the same request", () => {
    expect(hashPublicJobRequest(parsed({ ownerEmail: "pm@example.com" }))).toBe(
      hashPublicJobRequest(parsed({ ownerEmail: "PM@example.com" })),
    );
  });

  it("treats dueAt values that name the same instant as the same request", () => {
    expect(hashPublicJobRequest(parsed({ dueAt: "2026-11-15T17:00:00Z" }))).toBe(
      hashPublicJobRequest(parsed({ dueAt: "2026-11-15T17:00:00.000Z" })),
    );
    expect(hashPublicJobRequest(parsed({ dueAt: "2026-11-15T17:00:00Z" }))).toBe(
      hashPublicJobRequest(parsed({ dueAt: "2026-11-15T17:00:00+00:00" })),
    );
    expect(hashPublicJobRequest(parsed({ dueAt: "2026-11-15T17:00:00Z" }))).not.toBe(
      hashPublicJobRequest(parsed({ dueAt: "2026-11-15T17:00:00+10:00" })),
    );
  });

  it("treats metadata that differs only in key order as the same request", () => {
    const left = parsed({
      stringInput: {
        ...stringJob.stringInput,
        metadata: { instructions: "Keep names", tone: "formal" },
      },
    });
    const right = parsed({
      stringInput: {
        ...stringJob.stringInput,
        metadata: { tone: "formal", instructions: "Keep names" },
      },
    });
    expect(hashPublicJobRequest(left)).toBe(hashPublicJobRequest(right));
  });

  it("treats a blank description as omitted", () => {
    expect(hashPublicJobRequest(parsed({ description: "" }))).toBe(hashPublicJobRequest(parsed()));
  });
});

describe("hashPublicJobRequest file jobs", () => {
  const fileJob = {
    type: "file" as const,
    projectId: "project_123",
    fileInput: {
      sourceFileId: "file_123",
      fileFormat: "xliff" as const,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    },
  };

  function parsedFile(overrides: Record<string, unknown> = {}) {
    const result = createPublicJobBodySchema.safeParse({ ...fileJob, ...overrides });
    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error("expected a valid public file job body");
    }
    return result.data;
  }

  it("treats owner email case and matching dueAt instants as the same file request", () => {
    expect(
      hashPublicJobRequest(
        parsedFile({ ownerEmail: "pm@example.com", dueAt: "2026-11-15T17:00:00Z" }),
      ),
    ).toBe(
      hashPublicJobRequest(
        parsedFile({ ownerEmail: "PM@example.com", dueAt: "2026-11-15T17:00:00.000Z" }),
      ),
    );
  });

  it("treats file metadata that differs only in key order as the same request", () => {
    const left = parsedFile({
      fileInput: {
        ...fileJob.fileInput,
        metadata: { instructions: "Keep names", tone: "formal" },
      },
    });
    const right = parsedFile({
      fileInput: {
        ...fileJob.fileInput,
        metadata: { tone: "formal", instructions: "Keep names" },
      },
    });
    expect(hashPublicJobRequest(left)).toBe(hashPublicJobRequest(right));
  });

  it("treats a different native branch as a different request", () => {
    expect(hashPublicJobRequest(parsedFile())).not.toBe(
      hashPublicJobRequest(
        parsedFile({ fileInput: { ...fileJob.fileInput, branch: "feature-checkout" } }),
      ),
    );
    expect(
      hashPublicJobRequest(parsedFile({ fileInput: { ...fileJob.fileInput, branch: "main" } })),
    ).not.toBe(
      hashPublicJobRequest(
        parsedFile({ fileInput: { ...fileJob.fileInput, branch: "feature-checkout" } }),
      ),
    );
  });
});

describe("hashPublicJobRequest key jobs", () => {
  const keyJob = {
    type: "keys" as const,
    projectId: "project_123",
    keysInput: {
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      keys: ["home.title"],
    },
  };

  function parsedKeys(overrides: Record<string, unknown> = {}) {
    const result = createPublicJobBodySchema.safeParse({ ...keyJob, ...overrides });
    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error("expected a valid public key job body");
    }
    return result.data;
  }

  it("treats locale case as the same request", () => {
    expect(
      hashPublicJobRequest(
        parsedKeys({
          keysInput: { ...keyJob.keysInput, sourceLocale: "en-us", targetLocales: ["fr-fr"] },
        }),
      ),
    ).toBe(hashPublicJobRequest(parsedKeys()));
  });

  it("treats key order as the same request", () => {
    expect(
      hashPublicJobRequest(parsedKeys({ keysInput: { ...keyJob.keysInput, keys: ["b", "a"] } })),
    ).toBe(
      hashPublicJobRequest(parsedKeys({ keysInput: { ...keyJob.keysInput, keys: ["a", "b"] } })),
    );
  });

  it("refuses pre-translation changes, as public key jobs are tasks for people", () => {
    const result = createPublicJobBodySchema.safeParse({
      ...keyJob,
      keysInput: { ...keyJob.keysInput, pretranslation: { aiFill: false } },
    });
    expect(result.success).toBe(false);
  });
});

describe("hashPublicJobRequest assignees", () => {
  const fileTask = {
    type: "file" as const,
    projectId: "proj_1",
    fileInput: {
      sourceFileId: "file_1",
      fileFormat: "json" as const,
      sourceLocale: "en",
      targetLocales: ["fr", "de"],
      branch: "release/1",
      step: "proofread" as const,
    },
  };

  function parsedTask(overrides: Record<string, unknown>) {
    const result = createPublicJobBodySchema.safeParse({ ...fileTask, ...overrides });
    expect(result.success).toBe(true);
    if (!result.success) {
      throw new Error("expected a valid public job body");
    }
    return result.data;
  }

  it("treats email case and role order as the same request, and matches the public API", () => {
    const left = parsedTask({
      assignees: [
        { email: "Ana@Example.com", roles: ["translator", "reviewer"] },
        { teamId: "8F14E45F-CEEA-467A-9A36-DEDD4BEA2543" },
      ],
      assignment: { mode: "auto", strategy: "first", claimWithinHours: 24 },
    });
    const right = parsedTask({
      assignees: [
        { email: "ana@example.com", roles: ["reviewer", "translator"] },
        { teamId: "8f14e45f-ceea-467a-9a36-dedd4bea2543" },
      ],
      assignment: { mode: "auto", strategy: "first", claimWithinHours: 24 },
    });
    expect(hashPublicJobRequest(left)).toBe(hashPublicJobRequest(right));
    // apps/public-api TestJobCreateRequestHashMatchesPlatform holds the same digest.
    expect(hashPublicJobRequest(left)).toBe(
      "c70d373f476dafb5002ed9edf09b49fc9b69cf8a6d13a1caf2588fa812059da2",
    );
  });

  it("refuses an assignee that names both a person and a team", () => {
    const result = createPublicJobBodySchema.safeParse({
      ...fileTask,
      assignees: [{ email: "ana@example.com", teamId: "8f14e45f-ceea-467a-9a36-dedd4bea2543" }],
    });
    expect(result.success).toBe(false);
  });
});
