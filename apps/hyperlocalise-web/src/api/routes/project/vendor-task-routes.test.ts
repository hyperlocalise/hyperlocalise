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
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createApp } from "@/api/app";
import { refuseVendorUnlessAllowed } from "@/api/auth/vendor-access";
import type { WorkosAuthIdentity } from "@/api/auth/workos";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { createStoredFile } from "@/lib/file-storage/records";
import {
  findOwnedFileTask,
  resolveTaskRouteProjectAccess,
  TASK_PASSAGE_MAX_LENGTH,
  taskRouteAccessCovers,
  taskRouteAccessIsTaskScoped,
} from "@/lib/projects/jobs/task-access";
import { ensureTeamMembership } from "@/lib/teams/default-workspace-team";
import {
  generateContentEditorAiRecommendation,
  loadContentEditorSegmentConcordance,
} from "@/lib/translation/content-editor-core";

import { createMemoryFileStorageAdapter } from "../file/file.fixture";
import { insertStoredSourceFile } from "../public-jobs/public-jobs.fixture";
import { createProjectTestFixture } from "./project.fixture";

const { resolveApiAuthContextFromSessionMock } = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});
vi.mock("@/lib/reporting/capture", () => ({ captureJobStatus: vi.fn(async () => undefined) }));
// Without AWS credentials (CI) every SQS send waits about 2s before failing, which runs a test
// that changes a task's owner a few times past its timeout.
vi.mock("@/lib/activity-log/activity-log-writer", () => {
  const enqueued = () => ({ ok: true, value: { createdAt: new Date(), id: crypto.randomUUID() } });
  return {
    enqueueActivityLogEvent: vi.fn(async () => enqueued()),
    enqueueActivityLogEvents: vi.fn(async (inputs: unknown[]) => inputs.map(enqueued)),
  };
});
// The AI suggestion's own plan check and model call: only who may ask is under test here.
vi.mock("@/api/billing/ai-features-response", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/billing/ai-features-response")>()),
  rejectIfAiFeaturesUnavailable: vi.fn(async () => null),
}));
vi.mock("@/lib/translation/content-editor-core", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/translation/content-editor-core")>();
  return {
    ...original,
    loadContentEditorSegmentConcordance: vi.fn(original.loadContentEditorSegmentConcordance),
    generateContentEditorAiRecommendation: vi.fn(async () => ({
      ok: true,
      value: { text: "Bonjour" },
    })),
  };
});

const fixture = createProjectTestFixture();
const fileStorageAdapter = createMemoryFileStorageAdapter();
const app = createApp({ fileStorageAdapter });

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

/** The session function for tests, refusing a vendor exactly as the real one does. */
function useTestSessions() {
  resolveApiAuthContextFromSessionMock.mockImplementation(
    async (options: { cookie?: string; organizationSlug?: string; allowVendor?: boolean } = {}) => {
      const auth = globalThis.__resolveTestApiAuthContextFromSession?.(options) ?? null;
      if (auth) {
        refuseVendorUnlessAllowed(auth, options.allowVendor);
      }
      return auth;
    },
  );
}

/**
 * A project in the default team, owned by an admin, with two files. `person` is a second member
 * with the given role who is in no team unless a test adds them. "vendor" is a reviewer in a
 * vendor team; `vendorRole` gives them another role.
 */
async function setUp(
  role: OrganizationMembershipRole | "vendor",
  vendorRole: OrganizationMembershipRole = "reviewer",
) {
  useTestSessions();
  const { identity: admin, organization, project } = await fixture.createStoredProjectFixture();
  const personIdentity: WorkosAuthIdentity = fixture.createWorkosIdentityForOrganization(
    admin.organization,
    role === "vendor" ? vendorRole : role,
  );
  const headers = await fixture.authHeadersFor(personIdentity);
  const personId = await fixture.getLocalUserId(personIdentity.user.workosUserId);
  if (role === "vendor") {
    await fixture.joinVendorTeam(personIdentity);
  }
  const adminId = await fixture.getLocalUserId(admin.user.workosUserId);
  const slug = admin.organization.slug ?? "missing-slug";

  /** Adds a source file with one upload and one string. */
  async function addFile(sourcePath: string, branchName = "main", sourceText = "Hello") {
    const stored = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: sourcePath.split("/").at(-1),
      contentType: "application/json",
      sourceKind: "repository_file",
    });
    const [sourceFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({ organizationId: organization.id, projectId: project.id, sourcePath, branchName })
      .returning({ id: schema.repositorySourceFiles.id });
    const [version] = await db
      .insert(schema.repositorySourceFileVersions)
      .values({
        repositorySourceFileId: sourceFile!.id,
        organizationId: organization.id,
        projectId: project.id,
        sourcePath,
        storedFileId: stored.id,
      })
      .returning({ id: schema.repositorySourceFileVersions.id });
    await db.insert(schema.projectTranslationKeys).values({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile!.id,
      branchName,
      key: "greeting",
      sourceText,
      normalizedSourceText: sourceText.toLowerCase(),
    });
    versionByStoredFile.set(stored.id, version!.id);
    return { storedFileId: stored.id, sourceFileId: sourceFile!.id, sourcePath, sourceText };
  }
  // The upload each stored file was added with: a task names its file through it.
  const versionByStoredFile = new Map<string, string>();

  const file = await addFile("locales/app.json", "main", "Hello");
  const otherFile = await addFile("locales/other.json", "main", "Only in the other file");

  async function addTask(
    input: Partial<{
      ownerUserId: string;
      status: (typeof schema.jobs.$inferInsert)["status"];
      kind: (typeof schema.jobs.$inferInsert)["kind"];
      step: string;
      storedFileId: string | null;
      targetLocales: string[];
      afterJobId: string;
    }> = {},
  ) {
    const storedFileId = input.storedFileId === undefined ? file.storedFileId : input.storedFileId;
    const [job] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        ownerUserId: input.ownerUserId ?? personId,
        assigneeType: "user",
        kind: input.kind ?? "proofread",
        status: input.status ?? "waiting_for_review",
        afterJobId: input.afterJobId ?? null,
        inputPayload: {
          ...(storedFileId ? { sourceFileId: storedFileId } : {}),
          sourceLocale: "en-US",
          targetLocales: input.targetLocales ?? ["fr-FR"],
          metadata: input.step ? { workflowTaskStep: input.step } : {},
        },
      })
      .returning({ id: schema.jobs.id });
    await db.insert(schema.translationJobDetails).values({
      jobId: job!.id,
      type: "file",
      sourceFileVersionId: storedFileId ? (versionByStoredFile.get(storedFileId) ?? null) : null,
    });
    return job!.id;
  }

  const request = (method: string, path: string, body?: unknown) =>
    app.request(`http://localhost/api/orgs/${slug}${path}`, {
      method,
      headers: { ...headers, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const errorCode = async (response: Response) =>
    ((await response.json()) as { error?: string }).error;

  return {
    admin,
    adminId,
    organization,
    project,
    personIdentity,
    personId,
    file,
    otherFile,
    addFile,
    addTask,
    suggest: (targetLocale: string, sourceText = "Hello", sourcePath = "locales/app.json") =>
      request("POST", `/projects/${project.id}/files/detail/cat/recommendation`, {
        sourcePath,
        sourceLocale: "en-US",
        targetLocale,
        key: "greeting",
        sourceText,
        targetText: "",
      }),
    lookUp: (targetLocale: string, projectId = project.id, sourceText = "Hello") =>
      request("POST", `/projects/${projectId}/files/detail/cat/concordance`, {
        sourceLocale: "en-US",
        targetLocale,
        sourceText,
      }),
    asset: (fileId: string) => request("GET", `/projects/${project.id}/assets/${fileId}`),
    download: (sourcePath: string, locale: string) =>
      request(
        "GET",
        `/projects/${project.id}/files/translations/download?sourcePath=${encodeURIComponent(sourcePath)}&locale=${locale}`,
      ),
    request,
    errorCode,
    joinProjectTeam: () =>
      ensureTeamMembership({ teamId: project.teamId!, userId: personId, role: "member" }),
  };
}

/** Gives the project a glossary with one concept, "Hello", that has a French term. */
async function addHelloGlossary(
  s: Awaited<ReturnType<typeof setUp>>,
  values: Partial<typeof schema.glossaries.$inferInsert> = {},
) {
  const [glossary] = await db
    .insert(schema.glossaries)
    .values({
      organizationId: s.project.organizationId,
      name: "Product terms",
      sourceLocale: "en-US",
      status: "active",
      ...values,
    })
    .returning({ id: schema.glossaries.id });
  await db.insert(schema.projectGlossaries).values({
    organizationId: s.project.organizationId,
    projectId: s.project.id,
    glossaryId: glossary!.id,
    priority: 0,
  });
  const [concept] = await db
    .insert(schema.glossaryConcepts)
    .values({ glossaryId: glossary!.id, primaryTerm: "Hello", note: "Only on the first page" })
    .returning({ id: schema.glossaryConcepts.id });
  await db.insert(schema.glossaryTerms).values(
    [
      { locale: "en-US", term: "Hello" },
      { locale: "fr-FR", term: "Bonjour" },
    ].map((term) => ({
      ...term,
      glossaryId: glossary!.id,
      conceptId: concept!.id,
      sourceTerm: term.term,
      targetTerm: term.term,
      note: "Between us",
    })),
  );
  return { glossaryId: glossary!.id, conceptId: concept!.id };
}

async function jobStatus(jobId: string) {
  const [job] = await db
    .select({ status: schema.jobs.status })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, jobId));
  return job?.status;
}

describe("the job routes for a vendor", () => {
  it("is refused: their tasks are read and finished through go-svc", async () => {
    const s = await setUp("vendor");
    const task = await s.addTask();
    for (const [method, path] of [
      ["GET", `/jobs/${task}`],
      ["PATCH", `/jobs/${task}`],
      ["GET", `/projects/${s.project.id}/jobs`],
      ["GET", `/projects/${s.project.id}`],
      ["GET", `/projects`],
    ] as const) {
      const response = await s.request(method, path, method === "GET" ? undefined : {});
      expect(response.status, `${method} ${path}`).toBe(403);
    }
    expect(await jobStatus(task)).toBe("waiting_for_review");
  });
});

describe("pictures in comments", () => {
  /** A picture in the comments of a file, stored as go-svc does. */
  async function addPicture(
    s: Awaited<ReturnType<typeof setUp>>,
    metadata: Record<string, unknown>,
    projectId: string | null = s.project.id,
  ) {
    const file = await createStoredFile({
      organizationId: s.organization.id,
      projectId,
      role: "asset",
      sourceKind: "editor_upload",
      filename: "checkout.png",
      contentType: "image/png",
      content: Buffer.from("png"),
      metadata,
      adapter: fileStorageAdapter,
    });
    return async () => (await s.request("GET", `/files/${file.id}`)).status;
  }
  const inComment = (sourcePath: string, targetLocale: string) => ({
    uploadSurface: "string_comment",
    sourcePath,
    targetLocale,
  });

  it.each(["vendor", "translator"] as const)(
    "open for a %s through an open task on the file in the language",
    async (role) => {
      const s = await setUp(role);
      const theirs = await addPicture(s, inComment("locales/app.json", "fr-FR"));
      const otherLanguage = await addPicture(s, inComment("locales/app.json", "de-DE"));
      const otherFile = await addPicture(s, inComment("locales/other.json", "fr-FR"));
      expect(await theirs()).toBe(404);

      const task = await s.addTask({ targetLocales: ["fr-FR"] });
      expect(await theirs()).toBe(200);
      expect(await otherLanguage()).toBe(404);
      expect(await otherFile()).toBe(404);

      await db.update(schema.jobs).set({ status: "succeeded" }).where(eq(schema.jobs.id, task));
      expect(await theirs()).toBe(404);
    },
  );

  it("are the only workspace files a vendor gets", async () => {
    const s = await setUp("vendor");
    await s.addTask();
    // Without a project and an uploader, a file is open to every other member.
    expect(await (await addPicture(s, {}, null))()).toBe(404);
    expect(await (await addPicture(s, { uploadSurface: "markdown_editor" }))()).toBe(404);
    expect((await s.request("POST", "/files", {})).status).toBe(403);
  });

  it("open for the project's team, and for the languages a project is shared in", async () => {
    const s = await setUp("translator");
    const french = await addPicture(s, inComment("locales/app.json", "fr-FR"));
    const german = await addPicture(s, inComment("locales/app.json", "de-DE"));
    await db.insert(schema.projectAccessGrants).values({
      organizationId: s.organization.id,
      projectId: s.project.id,
      userId: s.personId,
      role: "viewer",
      locales: ["fr-FR"],
    });
    expect([await french(), await german()]).toEqual([200, 404]);

    await s.joinProjectTeam();
    expect([await french(), await german()]).toEqual([200, 200]);
  });
});

describe("pictures of glossary terms", () => {
  async function addPicture(s: Awaited<ReturnType<typeof setUp>>, glossaryId: string) {
    const file = await createStoredFile({
      organizationId: s.organization.id,
      projectId: null,
      role: "asset",
      sourceKind: "editor_upload",
      filename: "hello.png",
      contentType: "image/png",
      content: Buffer.from("png"),
      metadata: { uploadSurface: "glossary_concept", glossaryId },
      adapter: fileStorageAdapter,
    });
    return {
      id: file.id,
      open: async () => (await s.request("GET", `/files/${file.id}`)).status,
    };
  }

  it.each(["vendor", "translator"] as const)(
    "open for a %s while they have a task in a project with the glossary",
    async (role) => {
      const s = await setUp(role);
      const { glossaryId } = await addHelloGlossary(s, { controlLevel: "team" });
      const picture = await addPicture(s, glossaryId);
      const [unused] = await db
        .insert(schema.glossaries)
        .values({
          organizationId: s.organization.id,
          name: "Not used here",
          sourceLocale: "en-US",
          controlLevel: "team",
        })
        .returning({ id: schema.glossaries.id });
      const other = await addPicture(s, unused!.id);
      expect(await picture.open()).toBe(404);

      const task = await s.addTask();
      expect([await picture.open(), await other.open()]).toEqual([200, 404]);

      await db.update(schema.jobs).set({ status: "succeeded" }).where(eq(schema.jobs.id, task));
      expect(await picture.open()).toBe(404);
    },
  );

  it("open for people in a project with the glossary, and in the glossary's team", async () => {
    const s = await setUp("translator");
    const { glossaryId } = await addHelloGlossary(s, { controlLevel: "team" });
    const [teamOnly] = await db
      .insert(schema.glossaries)
      .values({
        organizationId: s.organization.id,
        name: "Of the team",
        sourceLocale: "en-US",
        controlLevel: "team",
        teamId: s.project.teamId,
      })
      .returning({ id: schema.glossaries.id });
    const inProject = await addPicture(s, glossaryId);
    const inTeam = await addPicture(s, teamOnly!.id);
    expect([await inProject.open(), await inTeam.open()]).toEqual([404, 404]);

    await s.joinProjectTeam();
    expect([await inProject.open(), await inTeam.open()]).toEqual([200, 200]);
  });

  it("come with the terms of a string, unless the picture is on another site", async () => {
    const s = await setUp("vendor");
    const { glossaryId, conceptId } = await addHelloGlossary(s);
    const picture = await addPicture(s, glossaryId);
    await s.addTask({ targetLocales: ["fr-FR"] });
    const shown = async (figure: string) => {
      await db
        .update(schema.glossaryConcepts)
        .set({ figure })
        .where(eq(schema.glossaryConcepts.id, conceptId));
      const body = (await (await s.lookUp("fr-FR")).json()) as {
        concordance: { glossaryConcepts: { pictureUrl?: string }[] };
      };
      return body.concordance.glossaryConcepts[0]?.pictureUrl;
    };
    expect(await shown(picture.id)).toBe(
      `/api/orgs/${s.admin.organization.slug}/files/${picture.id}`,
    );
    expect(await shown("https://example.com/hello.png")).toBeUndefined();
  });
});

describe("memory and glossary lookup", () => {
  it("answers a vendor for the languages of an open task, and nothing else", async () => {
    const s = await setUp("vendor");
    expect((await s.lookUp("fr-FR")).status).toBe(404);

    await s.addTask({ targetLocales: ["fr-FR"] });
    const response = await s.lookUp("fr-FR");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      concordance: { glossaryTerms: [], translationMemoryMatches: [] },
    });
    expect((await s.lookUp("de-DE")).status).toBe(404);
    expect((await s.lookUp("fr-FR", "project_that_is_not_theirs")).status).toBe(404);
    expect((await s.lookUp("fr-FR", "ext:crowdin:123")).status).toBe(404);
  });

  it("shows a vendor a concept's note, and not the notes on its terms", async () => {
    const s = await setUp("vendor");
    await s.addTask({ targetLocales: ["fr-FR"] });
    await addHelloGlossary(s, { icon: { type: "emoji", emoji: "🎨", color: "blush" } });
    type Term = { text: string; note?: string };
    const conceptsFor = async () => {
      const response = await s.lookUp("fr-FR");
      expect(response.status).toBe(200);
      const { concordance } = (await response.json()) as {
        concordance: {
          glossaryConcepts: {
            glossaryIcon?: unknown;
            note?: string;
            sourceTerms: Term[];
            targetTerms: Term[];
          }[];
        };
      };
      return concordance.glossaryConcepts.map(
        ({ glossaryIcon, note, sourceTerms, targetTerms }) => ({
          glossaryIcon,
          note,
          terms: [...sourceTerms, ...targetTerms].map((term) => [term.text, term.note]),
        }),
      );
    };

    expect(await conceptsFor()).toEqual([
      {
        glossaryIcon: { type: "emoji", emoji: "🎨", color: "blush" },
        note: "Only on the first page",
        terms: [
          ["Hello", undefined],
          ["Bonjour", undefined],
        ],
      },
    ]);
  });

  it("offers to change a term to the people who may change its glossary", async () => {
    type Concept = { glossaryId: string; conceptId?: string; canEdit?: boolean };
    const conceptFor = async (s: Awaited<ReturnType<typeof setUp>>, glossaryId: string) => {
      const response = await s.lookUp("fr-FR");
      expect(response.status).toBe(200);
      const { concordance } = (await response.json()) as {
        concordance: { glossaryConcepts: Concept[] };
      };
      return concordance.glossaryConcepts.find((concept) => concept.glossaryId === glossaryId);
    };

    const manager = await setUp("localization_manager");
    const managed = await addHelloGlossary(manager);
    expect(await conceptFor(manager, managed.glossaryId)).toMatchObject({
      conceptId: managed.conceptId,
      canEdit: true,
    });

    const translator = await setUp("translator");
    await translator.joinProjectTeam();
    const org = await addHelloGlossary(translator);
    const team = await addHelloGlossary(translator, {
      controlLevel: "team",
      teamId: translator.project.teamId,
    });
    expect((await conceptFor(translator, org.glossaryId))?.canEdit).toBeUndefined();
    expect((await conceptFor(translator, team.glossaryId))?.canEdit).toBe(true);

    const reviewer = await setUp("reviewer");
    await reviewer.joinProjectTeam();
    const reviewed = await addHelloGlossary(reviewer, {
      controlLevel: "team",
      teamId: reviewer.project.teamId,
    });
    expect((await conceptFor(reviewer, reviewed.glossaryId))?.canEdit).toBeUndefined();

    const vendor = await setUp("vendor", "translator");
    await vendor.addTask({ targetLocales: ["fr-FR"] });
    const shown = await conceptFor(vendor, (await addHelloGlossary(vendor)).glossaryId);
    expect(shown?.canEdit).toBeUndefined();
    expect(shown?.conceptId).toBeUndefined();
  });

  it("answers only for the text of a string in the task's file, so it cannot be used to browse", async () => {
    const s = await setUp("vendor");
    await s.addTask();
    expect((await s.lookUp("fr-FR", s.project.id, "Hello")).status).toBe(200);
    expect((await s.lookUp("fr-FR", s.project.id, "  Hello  ")).status).toBe(200);
    expect((await s.lookUp("fr-FR", s.project.id, "Any other words")).status).toBe(404);
    expect((await s.lookUp("fr-FR", s.project.id, s.otherFile.sourceText)).status).toBe(404);
  });

  it("answers for a string that begins or ends with a line break or a tab", async () => {
    const s = await setUp("vendor");
    await s.addTask();
    await db.insert(schema.projectTranslationKeys).values({
      organizationId: s.organization.id,
      projectId: s.project.id,
      repositorySourceFileId: s.file.sourceFileId,
      branchName: "main",
      key: "notice",
      sourceText: "\tTwo lines\nof text\n",
      normalizedSourceText: "two lines of text",
    });
    // As the editor sends it, and with the ends trimmed.
    expect((await s.lookUp("fr-FR", s.project.id, "\tTwo lines\nof text\n")).status).toBe(200);
    expect((await s.lookUp("fr-FR", s.project.id, "Two lines\nof text")).status).toBe(200);
    expect((await s.lookUp("fr-FR", s.project.id, "Two lines")).status).toBe(404);
  });

  it("answers for a string only in a language of the task that has it", async () => {
    const s = await setUp("vendor");
    await s.addTask();
    await s.addTask({ storedFileId: s.otherFile.storedFileId, targetLocales: ["de-DE"] });

    expect((await s.lookUp("de-DE", s.project.id, s.otherFile.sourceText)).status).toBe(200);
    // French belongs to the task on the first file, which does not have this string.
    expect((await s.lookUp("fr-FR", s.project.id, s.otherFile.sourceText)).status).toBe(404);
    expect((await s.lookUp("de-DE", s.project.id, "Hello")).status).toBe(404);
  });

  it("gives matches without links or the means to change them", async () => {
    const s = await setUp("vendor");
    await s.addTask();
    const [memory] = await db
      .insert(schema.memories)
      .values({ organizationId: s.organization.id, name: "Project memory" })
      .returning({ id: schema.memories.id });
    await db.insert(schema.projectMemories).values({
      organizationId: s.organization.id,
      projectId: s.project.id,
      memoryId: memory!.id,
    });
    await db.insert(schema.memoryEntries).values({
      memoryId: memory!.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Hello",
      normalizedSourceText: normalizeTranslationMemorySourceText("Hello"),
      targetText: "Bonjour",
    });

    type Match = { targetText: string; canEdit: boolean; canDelete: boolean; segmentRef?: unknown };
    const matchesFor = async (response: Response) =>
      ((await response.json()) as { concordance: { translationMemoryMatches: Match[] } })
        .concordance.translationMemoryMatches;

    const asVendor = await matchesFor(await s.lookUp("fr-FR"));
    expect(asVendor.map((match) => match.targetText)).toEqual(["Bonjour"]);
    expect(asVendor[0]).toMatchObject({ canEdit: false, canDelete: false });
    expect(asVendor[0]?.segmentRef).toBeUndefined();

    // The same lookup for the project's admin still carries the means to edit the entry.
    const admin = await fixture.authHeadersFor(s.admin);
    const asAdmin = await matchesFor(
      await app.request(
        `http://localhost/api/orgs/${s.admin.organization.slug}/projects/${s.project.id}/files/detail/cat/concordance`,
        {
          method: "POST",
          headers: { ...admin, "content-type": "application/json" },
          body: JSON.stringify({
            sourceLocale: "en-US",
            targetLocale: "fr-FR",
            sourceText: "Hello",
          }),
        },
      ),
    );
    expect(asAdmin[0]).toMatchObject({ targetText: "Bonjour", canEdit: true, canDelete: true });
    expect(asAdmin[0]?.segmentRef).toBeDefined();
  });

  it("names the people and project behind a match to a vendor only when the memory allows it", async () => {
    const s = await setUp("vendor");
    await s.addTask();
    await db
      .update(schema.users)
      .set({ firstName: "Ada", lastName: "Lovelace" })
      .where(eq(schema.users.id, s.adminId));
    const [memory] = await db
      .insert(schema.memories)
      .values({ organizationId: s.organization.id, name: "Project memory" })
      .returning({ id: schema.memories.id });
    await db.insert(schema.projectMemories).values({
      organizationId: s.organization.id,
      projectId: s.project.id,
      memoryId: memory!.id,
    });
    await db.insert(schema.memoryEntries).values({
      memoryId: memory!.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Hello",
      normalizedSourceText: normalizeTranslationMemorySourceText("Hello"),
      targetText: "Bonjour",
      provenance: "approved_job",
      reviewedByUserId: s.adminId,
      metadata: { projectId: s.project.id },
    });
    const names = { approvedBy: "Ada Lovelace", projectName: s.project.name };
    const lookUp = async () => {
      const response = await s.lookUp("fr-FR");
      const { concordance } = (await response.json()) as {
        concordance: { translationMemoryMatches: Array<{ provenance?: object }> };
      };
      return concordance.translationMemoryMatches[0]?.provenance;
    };

    expect(await lookUp()).toEqual({ lastChangedAt: expect.any(String) });
    await db
      .update(schema.memories)
      .set({ provenanceVisibility: "everyone" })
      .where(eq(schema.memories.id, memory!.id));
    expect(await lookUp()).toEqual({ ...names, lastChangedAt: expect.any(String) });
  });

  it("stops when the task is finished or given to someone else", async () => {
    const s = await setUp("vendor");
    const task = await s.addTask();
    expect((await s.lookUp("fr-FR")).status).toBe(200);
    await db.update(schema.jobs).set({ ownerUserId: s.adminId }).where(eq(schema.jobs.id, task));
    expect((await s.lookUp("fr-FR")).status).toBe(404);
    await db
      .update(schema.jobs)
      .set({ ownerUserId: s.personId, status: "succeeded" })
      .where(eq(schema.jobs.id, task));
    expect((await s.lookUp("fr-FR")).status).toBe(404);
  });

  it("answers a task owner outside the team the same way, and a teammate as before", async () => {
    const s = await setUp("translator");
    expect((await s.lookUp("fr-FR")).status).toBe(404);
    await s.addTask({ targetLocales: ["fr-FR"] });
    expect((await s.lookUp("fr-FR")).status).toBe(200);
    expect((await s.lookUp("de-DE")).status).toBe(404);

    await s.joinProjectTeam();
    expect((await s.lookUp("de-DE")).status).toBe(200);
  });
});

describe("the task's file", () => {
  it("gives a vendor the file of an open task and no other", async () => {
    const s = await setUp("vendor");
    expect(await s.errorCode(await s.asset(s.file.storedFileId))).toBe("project_not_found");

    await s.addTask();
    // Past the access check: the test storage holds no object, so the file itself is not found.
    expect(await s.errorCode(await s.asset(s.file.storedFileId))).toBe("not_found");
    expect(await s.errorCode(await s.asset(s.otherFile.storedFileId))).toBe("project_not_found");
  });

  it("gives a vendor the translation of the task's file in a task language only", async () => {
    const s = await setUp("vendor");
    await s.addTask({ targetLocales: ["fr-FR"] });

    expect(await s.errorCode(await s.download(s.otherFile.sourcePath, "fr-FR"))).toBe(
      "project_not_found",
    );
    expect(await s.errorCode(await s.download(s.file.sourcePath, "de-DE"))).toBe(
      "project_not_found",
    );
    // Past the access check, the route goes on to write the file. The fixture's upload has
    // no readable content, so the file itself cannot be written.
    const own = await s.download(s.file.sourcePath, "fr-FR");
    expect(await s.errorCode(own)).toBe("translation_file_unavailable");
  });

  it("gives a vendor a pseudo-translation of the task's file only", async () => {
    const s = await setUp("vendor");
    await s.addTask({ targetLocales: ["fr-FR"] });
    const pseudo = (sourcePath: string) =>
      s.request(
        "GET",
        `/projects/${s.project.id}/files/translations/download?sourcePath=${encodeURIComponent(sourcePath)}&pseudo=true&locale=en-XC`,
      );

    expect(await s.errorCode(await pseudo(s.otherFile.sourcePath))).toBe("project_not_found");
    // Past the access check: no go-svc runs here to change the text.
    expect((await pseudo(s.file.sourcePath)).status).not.toBe(404);
  });

  it("does not open the default branch's file to a task on another branch of that path", async () => {
    const s = await setUp("vendor");
    const onBranch = await s.addFile(s.file.sourcePath, "release", "Hello on release");
    await s.addTask({ storedFileId: onBranch.storedFileId });

    // The download serves the default branch only, which is not the task's file.
    expect(await s.errorCode(await s.download(s.file.sourcePath, "fr-FR"))).toBe(
      "project_not_found",
    );
    // The task's own upload is still theirs; the default branch's upload is not.
    expect(await s.errorCode(await s.asset(onBranch.storedFileId))).toBe("not_found");
    expect(await s.errorCode(await s.asset(s.file.storedFileId))).toBe("project_not_found");
    // Lookup is for the strings of the task's file, not the default branch's.
    expect((await s.lookUp("fr-FR", s.project.id, "Hello on release")).status).toBe(200);
    expect((await s.lookUp("fr-FR", s.project.id, "Hello")).status).toBe(404);
  });

  it("does not take a copy of the upload on another branch for the task's file", async () => {
    const s = await setUp("vendor");
    await s.addTask();
    // Creating a branch copies the upload record with the same stored file.
    const [branchFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: s.organization.id,
        projectId: s.project.id,
        sourcePath: s.file.sourcePath,
        branchName: "release",
      })
      .returning({ id: schema.repositorySourceFiles.id });
    await db.insert(schema.repositorySourceFileVersions).values({
      repositorySourceFileId: branchFile!.id,
      organizationId: s.organization.id,
      projectId: s.project.id,
      sourcePath: s.file.sourcePath,
      storedFileId: s.file.storedFileId,
    });

    const access = await resolveTaskRouteProjectAccess(
      globalThis.__testApiAuthContext!,
      s.project.id,
    );
    expect(access?.kind === "task" ? access.files.map((file) => file.branchName) : null).toEqual([
      "main",
    ]);
  });

  it("changes nothing for someone on the project's team", async () => {
    const s = await setUp("translator");
    await s.joinProjectTeam();
    expect(await s.errorCode(await s.asset(s.otherFile.storedFileId))).toBe("not_found");
    const other = await s.download(s.otherFile.sourcePath, "de-DE");
    expect(other.status === 200 ? "ok" : await s.errorCode(other)).not.toBe("project_not_found");
  });
});

describe("creating a job with an owner", () => {
  it("gives a vendor a translate or proofread task on a file, never the agent's job", async () => {
    const s = await setUp("vendor");
    const headers = await fixture.authHeadersFor(s.admin);
    const create = (kind: "proofread" | "translation", extra: Record<string, unknown> = {}) =>
      app.request(
        `http://localhost/api/orgs/${s.admin.organization.slug}/projects/${s.project.id}/jobs`,
        {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify({
            type: "file",
            title: "Homepage",
            kind,
            ownerWorkosUserId: s.personIdentity.user.workosUserId,
            fileInput: {
              sourceFileId: s.file.storedFileId,
              fileFormat: "json",
              sourceLocale: "en-US",
              targetLocales: ["fr-FR"],
            },
            ...extra,
          }),
        },
      );
    const stored = async (response: Response) => {
      const { job } = (await response.json()) as { job: { id: string } };
      const [row] = await db
        .select({
          ownerUserId: schema.jobs.ownerUserId,
          assigneeType: schema.jobs.assigneeType,
          status: schema.jobs.status,
        })
        .from(schema.jobs)
        .where(eq(schema.jobs.id, job.id));
      return row;
    };

    // A translation given to the agent has no owner, so a vendor never holds it.
    const refused = await create("translation", { assignToAgent: true });
    expect(refused.status).toBe(400);
    expect(await s.errorCode(refused)).toBe("invalid_job_assignees");

    // Without the agent, a translation with an owner is a translate task for that person.
    const translate = await create("translation");
    expect(translate.status).toBe(201);
    expect(await stored(translate)).toEqual({
      ownerUserId: s.personId,
      assigneeType: "user",
      status: "waiting_for_review",
    });

    const proofread = await create("proofread", {
      fileInput: {
        sourceFileId: s.otherFile.storedFileId,
        fileFormat: "json",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      },
    });
    expect(proofread.status).toBe(201);
    expect((await stored(proofread))?.ownerUserId).toBe(s.personId);
  });
});

describe("access through a task", () => {
  it("keeps a task owner's task when the project is also shared with them", async () => {
    const s = await setUp("translator");
    await s.addTask({ step: "edit", targetLocales: ["de-DE"] });
    // A grant on another language only: it must add French, not take German away.
    await db.insert(schema.projectAccessGrants).values({
      organizationId: s.organization.id,
      projectId: s.project.id,
      userId: s.personId,
      role: "translator",
      locales: ["fr-FR"],
    });

    const auth = globalThis.__testApiAuthContext!;
    const access = await resolveTaskRouteProjectAccess(auth, s.project.id);
    expect(access?.kind).toBe("team");
    // The grant's language on every file.
    expect(
      taskRouteAccessCovers(access!, { sourcePath: s.otherFile.sourcePath, locale: "fr-FR" }),
    ).toBe(true);
    expect(taskRouteAccessIsTaskScoped(access!, "fr-FR")).toBe(false);
    // The task's language on the task's file only.
    expect(taskRouteAccessCovers(access!, { sourcePath: s.file.sourcePath, locale: "de-DE" })).toBe(
      true,
    );
    expect(
      taskRouteAccessCovers(access!, { sourcePath: s.otherFile.sourcePath, locale: "de-DE" }),
    ).toBe(false);
    expect(taskRouteAccessIsTaskScoped(access!, "de-DE")).toBe(true);
    expect(taskRouteAccessCovers(access!, { locale: "ja-JP" })).toBe(false);

    expect((await s.lookUp("de-DE", s.project.id, "Hello")).status).toBe(200);
    expect((await s.lookUp("de-DE", s.project.id, s.otherFile.sourceText)).status).toBe(404);
    expect((await s.lookUp("ja-JP", s.project.id, "Hello")).status).toBe(404);
  });

  it("covers every upload of the task's file", async () => {
    const s = await setUp("vendor");
    await s.addTask();
    const newer = await insertStoredSourceFile({
      organizationId: s.organization.id,
      projectId: s.project.id,
      filename: "app.json",
      sourceKind: "repository_file",
    });
    await db.insert(schema.repositorySourceFileVersions).values({
      repositorySourceFileId: s.file.sourceFileId,
      organizationId: s.organization.id,
      projectId: s.project.id,
      sourcePath: s.file.sourcePath,
      storedFileId: newer.id,
    });

    const auth = globalThis.__testApiAuthContext!;
    const access = await resolveTaskRouteProjectAccess(auth, s.project.id);
    expect(access?.kind).toBe("task");
    expect(access?.kind === "task" ? access.files[0]?.storedFileIds.toSorted() : null).toEqual(
      [newer.id, s.file.storedFileId].toSorted(),
    );
    expect(taskRouteAccessCovers(access!, { sourceFileId: newer.id })).toBe(true);
    expect(taskRouteAccessCovers(access!, { sourceFileId: s.file.storedFileId })).toBe(true);
    expect(taskRouteAccessCovers(access!, { sourceFileId: s.otherFile.storedFileId })).toBe(false);
    expect(taskRouteAccessCovers(access!, { sourcePath: s.file.sourcePath, locale: "fr-FR" })).toBe(
      true,
    );
    expect(taskRouteAccessCovers(access!, { sourcePath: s.file.sourcePath, locale: "de-DE" })).toBe(
      false,
    );
  });

  it("finds the file of a task saved without its upload through its stored file", async () => {
    const s = await setUp("vendor");
    const jobId = await s.addTask();
    await db
      .update(schema.translationJobDetails)
      .set({ sourceFileVersionId: null })
      .where(eq(schema.translationJobDetails.jobId, jobId));

    const auth = globalThis.__testApiAuthContext!;
    const access = await resolveTaskRouteProjectAccess(auth, s.project.id);
    expect(access?.kind).toBe("task");
    expect(taskRouteAccessCovers(access!, { sourcePath: s.file.sourcePath, locale: "fr-FR" })).toBe(
      true,
    );
    expect(taskRouteAccessCovers(access!, { sourceFileId: s.otherFile.storedFileId })).toBe(false);
  });

  it("reads a task's step, and finds a waiting task only when asked", async () => {
    const s = await setUp("vendor");
    const ids = { organizationId: s.organization.id, userId: s.personId };
    const postEdit = await s.addTask({ step: "edit" });
    const proofread = await s.addTask();
    const waiting = await s.addTask({ status: "queued", afterJobId: postEdit });
    const queued = await s.addTask({ status: "queued" });

    expect(await findOwnedFileTask({ ...ids, jobId: postEdit })).toMatchObject({
      step: "edit",
      sourceFileId: s.file.storedFileId,
      targetLocales: ["fr-FR"],
      projectId: s.project.id,
    });
    expect((await findOwnedFileTask({ ...ids, jobId: proofread }))?.step).toBe("proofread");
    expect(await findOwnedFileTask({ ...ids, jobId: waiting })).toBeNull();
    expect(
      (await findOwnedFileTask({ ...ids, jobId: waiting, includeWaiting: true }))?.status,
    ).toBe("queued");
    // Queued without an earlier job is AI work that has not started, not a waiting task.
    expect(await findOwnedFileTask({ ...ids, jobId: queued, includeWaiting: true })).toBeNull();
    expect(await findOwnedFileTask({ ...ids, userId: s.adminId, jobId: proofread })).toBeNull();
  });
});

describe("the AI suggestion through a task", () => {
  it("is given for a string of an open task they own, in its languages only", async () => {
    const s = await setUp("vendor");
    const task = await s.addTask();

    expect((await s.suggest("fr-FR")).status).toBe(200);
    expect((await s.suggest("de-DE")).status).toBe(404);
    expect(
      (await s.suggest("fr-FR", "Only in the other file", s.otherFile.sourcePath)).status,
    ).toBe(404);

    await db.update(schema.jobs).set({ status: "succeeded" }).where(eq(schema.jobs.id, task));
    expect((await s.suggest("fr-FR")).status).toBe(404);
    expect((await s.suggest("fr-FR", "Bonjour tout le monde")).status).toBe(404);
  });

  it("is given for a passage of the task's file, without looking the passage up", async () => {
    const s = await setUp("vendor");
    await s.addTask();
    vi.mocked(loadContentEditorSegmentConcordance).mockClear();
    vi.mocked(generateContentEditorAiRecommendation).mockClear();

    // A sentence of the translation: no string of the task has it as its source.
    expect((await s.suggest("fr-FR", "Bonjour tout le monde")).status).toBe(200);
    expect((await s.suggest("fr-FR", "Only in the other file")).status).toBe(200);
    expect((await s.suggest("de-DE", "Hallo zusammen")).status).toBe(404);

    expect(loadContentEditorSegmentConcordance).not.toHaveBeenCalled();
    const calls = vi.mocked(generateContentEditorAiRecommendation).mock.calls;
    expect(calls).toHaveLength(2);
    for (const [input] of calls) {
      // Empty, not missing: missing ones would be looked up by the text.
      expect(input).toMatchObject({ glossaryTerms: [], translationMemoryMatches: [] });
    }
  });

  it("looks up only the task's strings inside a passage", async () => {
    const s = await setUp("vendor");
    await s.addTask();
    vi.mocked(loadContentEditorSegmentConcordance).mockClear();

    expect((await s.suggest("fr-FR", "# Hello\n\nOnly in the other file")).status).toBe(200);

    expect(loadContentEditorSegmentConcordance).toHaveBeenCalledTimes(1);
    expect(loadContentEditorSegmentConcordance).toHaveBeenCalledWith(
      expect.objectContaining({ sourceText: "Hello", targetLocale: "fr-FR" }),
    );
  });

  it("refuses a passage that is too long", async () => {
    const s = await setUp("vendor");
    await s.addTask();

    const response = await s.suggest("fr-FR", "a".repeat(TASK_PASSAGE_MAX_LENGTH + 1));
    expect(response.status).toBe(400);
    expect(await s.errorCode(response)).toBe("passage_too_long");
  });

  it("follows the person's role: refused to a vendor whose role runs no AI actions", async () => {
    const s = await setUp("vendor", "member");
    await s.addTask();

    expect((await s.suggest("fr-FR")).status).toBe(403);
  });
});

describe("a task given to a vendor team", () => {
  /** Who has the task, and the team it was given to: the team in its audience. */
  async function ownerOf(jobId: string) {
    const [job] = await db
      .select({ ownerUserId: schema.jobs.ownerUserId })
      .from(schema.jobs)
      .where(eq(schema.jobs.id, jobId));
    const [entry] = await db
      .select({ teamId: schema.jobAudienceEntries.teamId })
      .from(schema.jobAudienceEntries)
      .where(eq(schema.jobAudienceEntries.jobId, jobId));
    return { ownerUserId: job?.ownerUserId ?? null, ownerTeamId: entry?.teamId ?? null };
  }

  /** A vendor team, with the given person as its manager if any. */
  async function addVendorTeam(organizationId: string, managerUserId?: string) {
    const [team] = await db
      .insert(schema.teams)
      .values({ organizationId, slug: `agency-${randomUUID()}`, name: "Agency", isVendor: true })
      .returning({ id: schema.teams.id });
    if (managerUserId) {
      await db
        .insert(schema.teamMemberships)
        .values({ teamId: team!.id, userId: managerUserId, role: "manager" });
    }
    return team!.id;
  }

  // Handing a team's task out is served by go-svc (project-org-job-tasks.go) and tested there.

  it("is given to a vendor team from the owner picker, and taken back by choosing a person", async () => {
    const s = await setUp("admin");
    const managerIdentity = fixture.createWorkosIdentityForOrganization(
      s.admin.organization,
      "translator",
    );
    await fixture.authHeadersFor(managerIdentity);
    const teamId = await addVendorTeam(
      s.organization.id,
      await fixture.getLocalUserId(managerIdentity.user.workosUserId),
    );
    const task = await s.addTask({ ownerUserId: s.adminId });
    const patch = (body: unknown) => s.request("PATCH", `/jobs/${task}`, body);

    expect((await patch({ ownerTeamId: teamId })).status).toBe(200);
    expect(await ownerOf(task)).toEqual({ ownerUserId: null, ownerTeamId: teamId });

    // The team is the task's audience: only someone in it can be named owner. Giving it to anyone
    // else first makes it a task for one person (`PUT /jobs/{id}/audience`).
    const outside = await patch({ ownerWorkosUserId: s.personIdentity.user.workosUserId });
    expect(await s.errorCode(outside)).toBe("assignee_not_in_task_audience");
    expect((await patch({ ownerWorkosUserId: managerIdentity.user.workosUserId })).status).toBe(
      200,
    );
    expect(await ownerOf(task)).toEqual({
      ownerUserId: await fixture.getLocalUserId(managerIdentity.user.workosUserId),
      ownerTeamId: teamId,
    });
    // Choosing the team it is with takes it back from the person, for the team to claim.
    expect((await patch({ ownerTeamId: teamId })).status).toBe(200);
    expect(await ownerOf(task)).toEqual({ ownerUserId: null, ownerTeamId: teamId });

    // Only an open or waiting task on a file, and only a vendor team. An open translate task on a
    // file is one; an AI translation job is not.
    const translate = await s.addTask({ kind: "translation", step: "translate" });
    expect((await s.request("PATCH", `/jobs/${translate}`, { ownerTeamId: teamId })).status).toBe(
      200,
    );
    const aiJob = await s.addTask({ kind: "translation", status: "queued" });
    const aiResponse = await s.request("PATCH", `/jobs/${aiJob}`, { ownerTeamId: teamId });
    expect(await s.errorCode(aiResponse)).toBe("team_not_assignable");
    const finished = await s.addTask({ ownerUserId: s.adminId, status: "succeeded" });
    const finishedResponse = await s.request("PATCH", `/jobs/${finished}`, {
      ownerTeamId: teamId,
    });
    expect(await s.errorCode(finishedResponse)).toBe("team_not_assignable");

    // A vendor team with no manager, or whose manager's role only reads, would hold it unseen.
    const unmanaged = await addVendorTeam(s.organization.id);
    expect(await s.errorCode(await patch({ ownerTeamId: unmanaged }))).toBe("team_not_assignable");
    await db
      .update(schema.organizationMemberships)
      .set({ role: "member" })
      .where(
        eq(
          schema.organizationMemberships.userId,
          await fixture.getLocalUserId(managerIdentity.user.workosUserId),
        ),
      );
    expect(await s.errorCode(await patch({ ownerTeamId: teamId }))).toBe("team_not_assignable");
    const response = await patch({ ownerTeamId: s.project.teamId });
    expect(await s.errorCode(response)).toBe("team_not_assignable");
    const both = await patch({ ownerTeamId: teamId, ownerWorkosUserId: null });
    expect(both.status).toBe(400);
    expect(await ownerOf(task)).toEqual({ ownerUserId: null, ownerTeamId: teamId });
  });
});
