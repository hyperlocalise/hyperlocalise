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

import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import { createRepositorySourceFileVersion } from "@/lib/file-storage/records";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import {
  importApprovedProjectTranslationsFromEntries,
  upsertProjectTranslationKeysFromEntries,
} from "./project-translation-service";

const mocks = vi.hoisted(() => ({ validateSegment: vi.fn() }));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ qaReport: { validateSegment: mocks.validateSegment } }),
}));

const authFixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  mocks.validateSegment.mockReset();
  await authFixture.cleanup();
});

async function seedFile() {
  const { organization, user } = await authFixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: user.id,
      name: "Website",
      description: "",
      translationContext: "",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();
  await projectBranchService.ensureDefaultBranch({
    organizationId: organization.id,
    projectId: project!.id,
    createdByUserId: user.id,
  });
  const storedFile = await insertStoredSourceFile({
    organizationId: organization.id,
    projectId: project!.id,
    filename: "en.json",
    contentType: "application/json",
    sourceKind: "repository_file",
    metadata: { sourcePath: "locales/en.json" },
  });
  const version = await createRepositorySourceFileVersion({
    storedFile,
    sourcePath: "locales/en.json",
    branchName: "main",
  });
  await upsertProjectTranslationKeysFromEntries({
    organizationId: organization.id,
    projectId: project!.id,
    repositorySourceFileId: version.repositorySourceFileId,
    entries: ["open", "hidden", "locked", "brand", "approved", "blank"].map((key) => ({
      key,
      text: key === "brand" ? "Hyperlocalise" : `Source ${key}`,
      context: null,
    })),
  });
  const keys = await db
    .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, project!.id));
  const keyId = (key: string) => keys.find((row) => row.key === key)!.id;

  await db
    .update(schema.projectTranslationKeys)
    .set({ isHidden: true })
    .where(eq(schema.projectTranslationKeys.id, keyId("hidden")));
  await db.insert(schema.projectContentEditorSegmentLocks).values({
    organizationId: organization.id,
    projectId: project!.id,
    targetLocale: "fr-FR",
    externalStringId: keyId("locked"),
    lockedByUserId: user.id,
  });
  await db.insert(schema.projectTranslations).values({
    organizationId: organization.id,
    projectId: project!.id,
    translationKeyId: keyId("approved"),
    targetLocale: "fr-FR",
    text: "Approuvé",
    status: "approved",
  });

  return { organizationId: organization.id, projectId: project!.id, userId: user.id, keyId };
}

const entries = {
  open: "Ouvert",
  hidden: "Caché",
  locked: "Verrouillé",
  brand: "Hyperlocalise",
  approved: "Remplacé",
};

async function translationOf(keyId: string) {
  const [row] = await db
    .select({ text: schema.projectTranslations.text, status: schema.projectTranslations.status })
    .from(schema.projectTranslations)
    .where(
      and(
        eq(schema.projectTranslations.translationKeyId, keyId),
        eq(schema.projectTranslations.targetLocale, "fr-FR"),
      ),
    );
  return row ?? null;
}

describe("importApprovedTranslationsFromEntries with protections", () => {
  it("skips hidden, locked, equal-to-source and approved strings by default", async () => {
    const seed = await seedFile();
    // The cut would fall inside the emoji.
    const longKey = `${"k".repeat(198)}😀${"k".repeat(100)}`;
    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: seed.organizationId,
      projectId: seed.projectId,
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
      entries: { ...entries, blank: " ", gone: "Parti", [longKey]: "Long" },
      actorUserId: seed.userId,
      status: "needs_review",
      protections: {},
    });

    expect(result).toMatchObject({
      matched: 6,
      imported: 1,
      hidden: 1,
      locked: 1,
      equalToSource: 1,
      keptApproved: 1,
      skipped: 7,
      skippedKeys: {
        hidden: ["hidden"],
        locked: ["locked"],
        equalToSource: ["brand"],
        keptApproved: ["approved"],
        empty: ["blank"],
        unmatched: ["gone", `${"k".repeat(198)}…`],
      },
    });
    expect(await translationOf(seed.keyId("open"))).toEqual({
      text: "Ouvert",
      status: "needs_review",
    });
    expect(await translationOf(seed.keyId("hidden"))).toBeNull();
    expect(await translationOf(seed.keyId("locked"))).toBeNull();
    expect(await translationOf(seed.keyId("brand"))).toBeNull();
    expect(await translationOf(seed.keyId("approved"))).toEqual({
      text: "Approuvé",
      status: "approved",
    });
  });

  it("imports equal-to-source text and replaces approved ones when the person allows it", async () => {
    const seed = await seedFile();
    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: seed.organizationId,
      projectId: seed.projectId,
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
      entries,
      actorUserId: seed.userId,
      status: "needs_review",
      protections: { allowEqualToSource: true, overwriteApproved: true },
    });

    expect(result).toMatchObject({ imported: 3, hidden: 1, locked: 1, keptApproved: 0 });
    expect(await translationOf(seed.keyId("brand"))).toEqual({
      text: "Hyperlocalise",
      status: "needs_review",
    });
    expect(await translationOf(seed.keyId("approved"))).toEqual({
      text: "Remplacé",
      status: "needs_review",
    });
  });

  it("leaves integration imports without protections unchanged", async () => {
    const seed = await seedFile();
    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: seed.organizationId,
      projectId: seed.projectId,
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
      entries,
    });

    expect(result.imported).toBe(5);
    expect(result).not.toHaveProperty("hidden");
  });

  it("skips changed entries that fail a must-fix QA check", async () => {
    const seed = await seedFile();
    await db
      .update(schema.projects)
      .set({
        qaCheckPolicy: {
          ...DEFAULT_QA_POLICY,
          placeholder_mismatch: { enabled: true, severity: "error", dismissible: false },
        },
      })
      .where(eq(schema.projects.id, seed.projectId));
    mocks.validateSegment.mockResolvedValue({
      checks: [{ id: "placeholder-missing", category: "placeholder", status: "fail" }],
    });

    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: seed.organizationId,
      projectId: seed.projectId,
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
      // "approved" brings back its current text, which changes nothing, so it is not checked.
      entries: { open: "Ouvert", approved: "Approuvé" },
      actorUserId: seed.userId,
      status: "approve_changed",
      protections: { overwriteApproved: true },
    });

    expect(result).toMatchObject({
      imported: 0,
      unchanged: 1,
      qaMustFix: 1,
      qaMustFixKeys: ["open"],
      skipped: 1,
    });
    expect(mocks.validateSegment).toHaveBeenCalledTimes(1);
    expect(mocks.validateSegment.mock.calls[0]![0]).toMatchObject({
      sourceText: "Source open",
      targetText: "Ouvert",
      targetLocale: "fr-FR",
    });
    expect(await translationOf(seed.keyId("open"))).toBeNull();
  });

  it("does not call go-svc when the policy has no must-fix check", async () => {
    const seed = await seedFile();
    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: seed.organizationId,
      projectId: seed.projectId,
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
      entries: { open: "Ouvert" },
      actorUserId: seed.userId,
      status: "needs_review",
      protections: {},
    });

    expect(result).toMatchObject({ imported: 1, qaMustFix: 0 });
    expect(mocks.validateSegment).not.toHaveBeenCalled();
  });

  describe("with ignoreLineBreakStyle", () => {
    async function seedWindowsLineBreaks() {
      const seed = await seedFile();
      await db
        .update(schema.projectTranslationKeys)
        .set({ sourceText: "Hyper\r\nlocalise" })
        .where(eq(schema.projectTranslationKeys.id, seed.keyId("brand")));
      await db.insert(schema.projectTranslations).values({
        organizationId: seed.organizationId,
        projectId: seed.projectId,
        translationKeyId: seed.keyId("open"),
        targetLocale: "fr-FR",
        text: "Ouvert\r\nici",
        status: "needs_review",
      });
      const importEntries = (
        input: Partial<Parameters<typeof importApprovedProjectTranslationsFromEntries>[0]>,
      ) =>
        importApprovedProjectTranslationsFromEntries({
          organizationId: seed.organizationId,
          projectId: seed.projectId,
          sourcePath: "locales/en.json",
          targetLocale: "fr-FR",
          entries: { open: "Ouvert\nici", brand: "Hyper\nlocalise" },
          actorUserId: seed.userId,
          ignoreLineBreakStyle: true,
          protections: {},
          ...input,
        });
      return { ...seed, importEntries };
    }

    it("leaves text that differs only in line breaks alone", async () => {
      const seed = await seedWindowsLineBreaks();
      await db
        .update(schema.projects)
        .set({
          qaCheckPolicy: {
            ...DEFAULT_QA_POLICY,
            placeholder_mismatch: { enabled: true, severity: "error", dismissible: false },
          },
        })
        .where(eq(schema.projects.id, seed.projectId));

      expect(await seed.importEntries({ status: "approve_changed" })).toMatchObject({
        imported: 0,
        unchanged: 1,
        equalToSource: 1,
        qaMustFix: 0,
      });
      expect(mocks.validateSegment).not.toHaveBeenCalled();
      expect(await translationOf(seed.keyId("open"))).toEqual({
        text: "Ouvert\r\nici",
        status: "needs_review",
      });
      expect(await translationOf(seed.keyId("brand"))).toBeNull();
    });

    it("approves such text with its stored line breaks when every entry is approved", async () => {
      const seed = await seedWindowsLineBreaks();
      expect(await seed.importEntries({ status: "approved" })).toMatchObject({ imported: 1 });
      expect(await translationOf(seed.keyId("open"))).toEqual({
        text: "Ouvert\r\nici",
        status: "approved",
      });
    });

    it("still imports text with other changes", async () => {
      const seed = await seedWindowsLineBreaks();
      const result = await seed.importEntries({
        status: "needs_review",
        entries: { open: "Ouvert\nlà" },
      });
      expect(result).toMatchObject({ imported: 1, unchanged: 0 });
      expect((await translationOf(seed.keyId("open")))?.text).toBe("Ouvert\nlà");
    });

    it("counts line breaks as a change without the option", async () => {
      const seed = await seedWindowsLineBreaks();
      const result = await seed.importEntries({
        status: "needs_review",
        ignoreLineBreakStyle: false,
      });
      expect(result).toMatchObject({ imported: 2, unchanged: 0 });
    });
  });
});
