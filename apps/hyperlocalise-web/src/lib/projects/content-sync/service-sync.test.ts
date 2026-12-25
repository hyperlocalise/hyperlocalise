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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { importZendesk, pushZendesk, importNotion, pushNotion, importDrive, pushDrive } = vi.hoisted(
  () => ({
    importZendesk: vi.fn(),
    pushZendesk: vi.fn(),
    importNotion: vi.fn(),
    pushNotion: vi.fn(),
    importDrive: vi.fn(),
    pushDrive: vi.fn(),
  }),
);

vi.mock("@/lib/zendesk/import-zendesk-articles", () => ({
  runImportZendeskArticles: importZendesk,
}));
vi.mock("@/lib/zendesk/push-zendesk-translations", () => ({
  runPushZendeskTranslations: pushZendesk,
}));
vi.mock("@/lib/notion/import-notion-pages", () => ({ runImportNotionPages: importNotion }));
vi.mock("@/lib/notion/push-notion-translations", () => ({
  runPushNotionTranslations: pushNotion,
}));
vi.mock("@/lib/google-drive/import-google-drive-files", () => ({
  runImportGoogleDriveFiles: importDrive,
}));
vi.mock("@/lib/google-drive/push-google-drive-translations", () => ({
  runPushGoogleDriveTranslations: pushDrive,
}));

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import type { ContentSyncConfig } from "@/lib/agents/content-sync/content-sync-types";
import { db, schema } from "@/lib/database/client";
import { NotionError } from "@/lib/notion/client";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import { saveProjectContentSync } from "./project-content-sync";
import { executeServiceContentSync, nameOfItems } from "./service-sync";

const ITEM_IDS = [
  "0b8f5c2e-6a1d-4e3f-9c7b-2d4a8e6f1b01",
  "0b8f5c2e-6a1d-4e3f-9c7b-2d4a8e6f1b02",
] as const;

const authFixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  importZendesk.mockResolvedValue({
    imported: 2,
    skipped: 5,
    skippedDrafts: 1,
    skippedOtherLanguage: 2,
    failed: 1,
  });
  importNotion.mockResolvedValue({
    imported: 1,
    skipped: 0,
    skippedOtherLanguage: 0,
    failed: 0,
    unavailable: ["page-9"],
    limited: true,
  });
  importDrive.mockResolvedValue({
    imported: 3,
    skipped: 4,
    skippedFiles: [{ name: "photo.png" }],
    failed: 0,
    truncated: 0,
  });
});

afterEach(async () => {
  vi.resetAllMocks();
  await authFixture.cleanup();
});

async function createSync(
  config: Pick<ContentSyncConfig, "provider" | "connectionId"> & Partial<ContentSyncConfig>,
  targetLocales = ["fr-FR"],
) {
  const { organization, user } = await authFixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: user.id,
      name: "Sync project",
      sourceLocale: "en-US",
      targetLocales,
    })
    .returning();
  const saved = await saveProjectContentSync({
    organizationId: organization.id,
    projectId: project!.id,
    syncConfig: { resourceKey: "Help", providerFolder: "", projectFolder: "help", ...config },
    schedule: "manual",
    userId: user.id,
  });
  if (!saved.ok) {
    throw new Error(`expected the sync to be saved: ${saved.error.code}`);
  }
  return () =>
    executeServiceContentSync({
      organizationId: organization.id,
      projectId: project!.id,
      syncId: saved.value.id,
      provider: config.provider as "zendesk" | "notion" | "google_drive",
    });
}

describe("executeServiceContentSync", () => {
  it("runs Zendesk with the saved choices, and never replaces text written there", async () => {
    pushZendesk.mockResolvedValue({
      outcomes: [
        { locale: "fr-FR", status: "translated" },
        { locale: "de-DE", status: "failed", reason: "zendesk_error" },
        { locale: "de-DE", status: "skipped", reason: "incomplete_translations" },
        { locale: "fr-FR", status: "skipped", reason: "changed_in_zendesk" },
        { locale: "fr-FR", status: "skipped", reason: "already_up_to_date" },
        { locale: "vi-VN", status: "skipped", reason: "target_locale_unmapped" },
        { locale: "vi-VN", status: "skipped", reason: "target_locale_unmapped" },
      ],
    });
    const connectionId = randomUUID();
    const run = await createSync({
      provider: "zendesk",
      connectionId,
      items: [{ kind: "section", id: "501", title: "First steps" }],
      publishTranslations: true,
    });

    expect(await run()).toEqual({
      ok: true,
      value: {
        pulled: { uploaded: 2, skipped: 5, failed: 1, leftOut: 3, limited: false },
        pushed: {
          written: 1,
          failed: 1,
          heldBack: 1,
          kept: 1,
          remaining: 0,
          missingLocales: ["vi-VN"],
        },
      },
    });
    const { automation } = importZendesk.mock.calls[0]![0];
    expect(automation.toolConfig.zendesk).toMatchObject({
      enabled: true,
      connectionId,
      sectionIds: ["501"],
      includeDrafts: false,
      publishTranslations: true,
    });
    expect(automation.toolConfig.zendesk.overwriteRemoteChanges ?? false).toBe(false);
  });

  it("brings in Notion pages with the account they were chosen with", async () => {
    const items: ContentSyncConfig["items"] = [
      { kind: "page", id: ITEM_IDS[0], title: "Handbook" },
      { kind: "database", id: ITEM_IDS[1], title: "Articles" },
    ];
    pushNotion.mockRejectedValue(new Error("fetch failed"));
    const run = await createSync({ provider: "notion", connectionId: "user_ada", items });

    // What came in stays when the translations can't be sent.
    expect(await run()).toMatchObject({
      ok: true,
      value: {
        pulled: { uploaded: 1, failed: 1, limited: true },
        pushed: { written: 0, error: { code: "content_sync_service_unavailable" } },
      },
    });
    expect(importNotion.mock.calls[0]![0].automation.toolConfig.notion).toMatchObject({
      workosUserId: "user_ada",
      sources: items,
      includeSubpages: false,
    });
  });

  it("counts the Google Drive files that can't be translated", async () => {
    pushDrive.mockResolvedValue({
      pushed: 2,
      failed: 0,
      skippedFiles: [
        { locales: [{ locale: "fr-FR", reason: "no_approved_translations" }] },
        { locales: [{ locale: "fr-FR", reason: "unchanged" }] },
      ],
    });
    const run = await createSync({
      provider: "google_drive",
      connectionId: "user_ada",
      items: [
        { kind: "folder", id: ITEM_IDS[0], title: "Website" },
        { kind: "file", id: ITEM_IDS[1], title: "Prices.xlsx" },
      ],
    });
    expect(await run()).toMatchObject({
      ok: true,
      value: {
        pulled: { uploaded: 3, skipped: 3, leftOut: 1 },
        pushed: { written: 2, heldBack: 1 },
      },
    });
    expect(importDrive.mock.calls[0]![0].automation.toolConfig.googleDrive).toMatchObject({
      folderIds: [ITEM_IDS[0], ITEM_IDS[1]],
    });
  });

  it("only brings content in while the project has no languages", async () => {
    const run = await createSync({ provider: "zendesk", connectionId: randomUUID() }, []);
    expect(await run()).toMatchObject({ ok: true, value: { pushed: { written: 0 } } });
    expect(pushZendesk).not.toHaveBeenCalled();
  });

  it("says that the account has to be connected again", async () => {
    importNotion.mockRejectedValue(
      new NotionError("notion_needs_reauthorization", "Connect Notion again."),
    );
    const run = await createSync({
      provider: "notion",
      connectionId: "user_ada",
      items: [{ kind: "page", id: ITEM_IDS[0], title: "Handbook" }],
    });
    expect(await run()).toMatchObject({
      ok: false,
      error: { code: "content_sync_service_needs_reconnect" },
    });
  });
});

describe("nameOfItems", () => {
  it("names the first and counts the others", () => {
    const page = { kind: "page" as const, id: "1", title: "" };
    expect(nameOfItems([page], "Notion")).toBe("Notion");
    expect(nameOfItems([{ ...page, title: "Handbook" }, page, page], "Notion")).toBe("Handbook +2");
  });
});
