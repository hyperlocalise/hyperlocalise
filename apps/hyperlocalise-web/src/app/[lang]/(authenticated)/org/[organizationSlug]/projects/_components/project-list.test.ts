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

import { mapProjectToListRow, type ApiProject } from "./project-list";

function createProject(overrides: Partial<ApiProject> = {}): ApiProject {
  return {
    id: "project_1234abcd",
    name: "Website Launch",
    description: "Marketing site refresh",
    translationContext: "Use a concise launch voice.",
    createdAt: "2026-04-29T00:00:00.000Z",
    updatedAt: "2026-04-30T03:20:00.000Z",
    ...overrides,
  };
}

describe("mapProjectToListRow", () => {
  it("maps API project fields into the project list row model", () => {
    const row = mapProjectToListRow(createProject());

    expect(row).toMatchObject({
      id: "project_1234abcd",
      name: "Website Launch",
      key: "WL",
      description: "Marketing site refresh",
      descriptionValue: "Marketing site refresh",
      translationContext: "Use a concise launch voice.",
      translationContextValue: "Use a concise launch voice.",
    });
    expect(row.created).toContain("2026");
    expect(row.updated).toContain("2026");
  });

  it("falls back when optional database fields are empty or missing", () => {
    const row = mapProjectToListRow(
      createProject({
        name: "",
        description: null,
        translationContext: undefined,
        createdAt: null,
        updatedAt: "not-a-date",
      }),
    );

    expect(row.key).toBe("1234");
    expect(row.description).toBe("No description");
    expect(row.descriptionValue).toBe("");
    expect(row.translationContext).toBe("No translation context");
    expect(row.translationContextValue).toBe("");
    expect(row.created).toBe("Created date unavailable");
    expect(row.updated).toBe("Updated date unavailable");
  });

  it("accepts date objects from database rows", () => {
    const row = mapProjectToListRow(
      createProject({
        createdAt: new Date("2026-04-29T00:00:00.000Z"),
        updatedAt: new Date("2026-04-30T03:20:00.000Z"),
      }),
    );

    expect(row.created).toContain("2026");
    expect(row.updated).toContain("2026");
  });

  it("keeps times as ISO, so the overview can compare them and show them in any time zone", () => {
    const row = mapProjectToListRow(
      createProject({
        updatedAt: "2026-04-30T03:20:00.000Z",
        lastSyncedAt: "2026-04-30T03:20:45.000Z",
        lastSyncErrorAt: "2026-04-29T01:00:00.000Z",
      }),
    );

    expect(row.updated).toBe("2026-04-30T03:20:00.000Z");
    expect(row.lastSyncedAt).toBe("2026-04-30T03:20:45.000Z");
    expect(row.lastSyncErrorAt).toBe("2026-04-29T01:00:00.000Z");
  });

  it("maps logo and last activity fields for live TMS projects", () => {
    const row = mapProjectToListRow(
      createProject({
        source: "external_tms",
        externalProviderKind: "crowdin",
        logoUrl: "data:image/png;base64,abc123",
        lastActivityAt: "2026-04-30T03:20:00.000Z",
      }),
    );

    expect(row.logoUrl).toBe("data:image/png;base64,abc123");
    expect(row.lastActivityAt).toBe("2026-04-30T03:20:00.000Z");
  });
});
