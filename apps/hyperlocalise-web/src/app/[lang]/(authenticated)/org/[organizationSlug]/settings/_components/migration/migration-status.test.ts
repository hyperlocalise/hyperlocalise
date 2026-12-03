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
  latestMigrationByExternalId,
  migrationBadge,
  migrationProgressPercent,
  type MigrationView,
} from "./migration-status";

function view(overrides: Partial<MigrationView> = {}): MigrationView {
  return {
    id: "m1",
    resourceKind: "project",
    externalId: "42",
    externalName: "Website",
    targetId: null,
    status: "running",
    stage: "files",
    progress: {
      filesTotal: 10,
      filesImported: 5,
      translationsTotal: 0,
      translationsDone: 0,
      locales: ["fr", "de"],
      branches: [],
    },
    failures: [],
    errorCode: null,
    createdAt: "2026-12-03T00:00:00.000Z",
    completedAt: null,
    ...overrides,
  };
}

describe("migrationProgressPercent", () => {
  it("counts files as the first half and translations as the second", () => {
    expect(migrationProgressPercent(view())).toBe(25);
    expect(
      migrationProgressPercent(
        view({
          stage: "translations",
          progress: {
            filesTotal: 10,
            filesImported: 10,
            translationsTotal: 20,
            translationsDone: 10,
            locales: ["fr", "de"],
            branches: [],
          },
        }),
      ),
    ).toBe(75);
  });

  it("is 0 before work starts and 100 once done, whatever the counts say", () => {
    expect(migrationProgressPercent(view({ stage: "queued" }))).toBe(0);
    expect(migrationProgressPercent(view({ stage: "done", progress: null }))).toBe(100);
  });

  it("treats a project with no files as having finished that half", () => {
    expect(
      migrationProgressPercent(
        view({
          stage: "translations",
          progress: {
            filesTotal: 0,
            filesImported: 0,
            translationsTotal: 0,
            translationsDone: 0,
            locales: [],
            branches: [],
          },
        }),
      ),
    ).toBe(100);
  });
});

describe("migrationBadge", () => {
  it("maps every status", () => {
    expect(migrationBadge({ status: "queued" })).toBe("moving");
    expect(migrationBadge({ status: "running" })).toBe("moving");
    expect(migrationBadge({ status: "succeeded" })).toBe("moved");
    expect(migrationBadge({ status: "completed_with_errors" })).toBe("movedWithIssues");
    expect(migrationBadge({ status: "failed" })).toBe("failed");
  });
});

describe("latestMigrationByExternalId", () => {
  it("keeps the first (newest) row per resource of the requested kind", () => {
    const newest = view({ id: "new", status: "succeeded" });
    const older = view({ id: "old", status: "failed" });
    const glossary = view({ id: "g", resourceKind: "glossary", externalId: "42" });
    const latest = latestMigrationByExternalId([newest, older, glossary], "project");
    expect(latest.get("42")?.id).toBe("new");
    expect(latest.size).toBe(1);
  });
});
