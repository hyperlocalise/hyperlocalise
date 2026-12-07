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

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { isErr, isOk } from "@/lib/primitives/result/results";

import type { VisualWorkScope } from "../schema/types";
import { planWorkUnits, uncoveredUnitParts } from "./work-plan";
import { resolveWorkScope, type ResolvedWork } from "./work-scope";
import {
  insertWorkFile,
  insertWorkKey,
  insertWorkTranslation,
  setProjectTargetLocales,
} from "./work-scope.fixture";

const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await projectFixture.cleanup();
});

const EVERYTHING: VisualWorkScope = {
  files: { mode: "project" },
  languages: { mode: "project" },
  strings: { state: "all" },
};

async function setup() {
  const { organization, project } = await projectFixture.createStoredProjectFixture();
  await setProjectTargetLocales(project, ["fr-FR", "fr-CA", "de-DE", "ja-JP"]);
  const home = await insertWorkFile(project, "locales/home.json", { workflowRunId: "sync-1" });
  const checkout = await insertWorkFile(project, "locales/checkout.json", {
    workflowRunId: "sync-1",
  });
  const legal = await insertWorkFile(project, "docs/legal.md");
  return { organization, project, home, checkout, legal };
}

async function resolve(
  project: { id: string; organizationId: string },
  scope: Partial<VisualWorkScope>,
  run: { trigger?: Record<string, unknown>; nodes?: Record<string, Record<string, unknown>> } = {},
): Promise<ResolvedWork> {
  const result = await resolveWorkScope({
    organizationId: project.organizationId,
    projectId: project.id,
    scope: { ...EVERYTHING, ...scope },
    ...run,
  });
  if (!isOk(result)) throw new Error(`expected resolved work, got ${result.error.code}`);
  return result.value;
}

const paths = (work: ResolvedWork) => work.files.map((file) => file.path).toSorted();

describe("resolveWorkScope files", () => {
  it("takes the trigger's files, or the one file of an older payload", async () => {
    const { project, home, checkout } = await setup();

    const batch = await resolve(
      project,
      { files: { mode: "trigger" } },
      {
        trigger: {
          batch: { id: "sync-1", branch: "main" },
          files: [
            {
              sourceFileId: checkout.sourceFileId,
              sourceFileVersionId: checkout.sourceFileVersionId,
            },
            { sourceFileId: home.sourceFileId, sourceFileVersionId: home.sourceFileVersionId },
            { sourceFileId: "file_unknown" },
          ],
        },
      },
    );
    // The trigger's order is kept; a file that is not the project's is left out.
    expect(batch.files).toEqual([
      {
        sourceFileId: checkout.sourceFileId,
        repositorySourceFileId: checkout.repositorySourceFileId,
        path: "locales/checkout.json",
        name: "checkout.json",
      },
      {
        sourceFileId: home.sourceFileId,
        repositorySourceFileId: home.repositorySourceFileId,
        path: "locales/home.json",
        name: "home.json",
      },
    ]);
    expect(batch).toMatchObject({ projectId: project.id, branch: "main", sourceLocale: "en-US" });

    const single = await resolve(
      project,
      { files: { mode: "trigger" } },
      { trigger: { sourceFileId: home.sourceFileId } },
    );
    expect(paths(single)).toEqual(["locales/home.json"]);

    const none = await resolve(project, { files: { mode: "trigger" } }, { trigger: {} });
    expect(none.files).toEqual([]);
    expect(none.counts).toMatchObject({ files: 0, strings: 0 });
  });

  it("resolves the trigger's files on the trigger's branch", async () => {
    const { project } = await setup();
    const onBranch = await insertWorkFile(project, "locales/home.json", { branch: "release" });

    const work = await resolve(
      project,
      { files: { mode: "trigger" } },
      {
        trigger: {
          batch: { id: "b", branch: "release" },
          files: [{ sourceFileId: onBranch.sourceFileId }],
        },
      },
    );
    expect(work.branch).toBe("release");
    expect(work.files.map((file) => file.repositorySourceFileId)).toEqual([
      onBranch.repositorySourceFileId,
    ]);
  });

  it("takes the files an earlier step worked on", async () => {
    const { project, home } = await setup();

    const work = await resolve(
      project,
      { files: { mode: "step", nodeId: "translate" } },
      {
        nodes: {
          translate: {
            work: { files: [{ sourceFileId: home.sourceFileId, path: "x", name: "x" }] },
          },
        },
      },
    );
    expect(paths(work)).toEqual(["locales/home.json"]);

    const missing = await resolveWorkScope({
      organizationId: project.organizationId,
      projectId: project.id,
      scope: { ...EVERYTHING, files: { mode: "step", nodeId: "translate" } },
      nodes: { translate: { jobId: "job_1" } },
    });
    expect(isErr(missing) && missing.error.code).toBe("scope_step_has_no_work");
  });

  it("matches patterns, picked files, the whole project and a value", async () => {
    const { project, home, legal } = await setup();
    // Another branch's copy is not a file of the default branch.
    await insertWorkFile(project, "locales/extra.json", { branch: "release" });

    expect(
      paths(await resolve(project, { files: { mode: "patterns", patterns: ["locales/*.json"] } })),
    ).toEqual(["locales/checkout.json", "locales/home.json"]);
    expect(
      paths(
        await resolve(project, {
          files: { mode: "patterns", syntax: "regex", patterns: ["^docs/"] },
        }),
      ),
    ).toEqual(["docs/legal.md"]);
    expect(paths(await resolve(project, { files: { mode: "patterns", patterns: [] } }))).toEqual(
      [],
    );
    expect(
      paths(
        await resolve(project, {
          files: { mode: "picked", sourceFileIds: [legal.sourceFileId, home.sourceFileId] },
        }),
      ),
    ).toEqual(["docs/legal.md", "locales/home.json"]);
    expect(paths(await resolve(project, { files: { mode: "project" } }))).toEqual([
      "docs/legal.md",
      "locales/checkout.json",
      "locales/home.json",
    ]);
    expect(
      paths(
        await resolve(
          project,
          { files: { mode: "value", template: "{{ nodes.list.sourceFileIds }}" } },
          { nodes: { list: { sourceFileIds: [home.sourceFileId, legal.sourceFileId] } } },
        ),
      ),
    ).toEqual(["docs/legal.md", "locales/home.json"]);
    expect(
      paths(
        await resolve(
          project,
          { files: { mode: "value", template: "{{ trigger.sourceFileId }}" } },
          { trigger: { sourceFileId: home.sourceFileId } },
        ),
      ),
    ).toEqual(["locales/home.json"]);
  });

  it("does not read another organization's project", async () => {
    const { project } = await setup();
    const other = await projectFixture.createStoredProjectFixture();
    const result = await resolveWorkScope({
      organizationId: other.organization.id,
      projectId: project.id,
      scope: EVERYTHING,
    });
    expect(isErr(result) && result.error.code).toBe("project_not_found");
  });
});

describe("resolveWorkScope languages", () => {
  it("keeps only project languages, a language alone standing for its regions", async () => {
    const { organization, project } = await setup();
    const [group] = await db
      .insert(schema.workspaceLanguageGroups)
      .values({
        organizationId: organization.id,
        name: "Tier 1",
        locales: ["fr", "ja-JP", "ko-KR"],
      })
      .returning({ id: schema.workspaceLanguageGroups.id });

    const languages = async (
      scope: VisualWorkScope["languages"],
      run: Parameters<typeof resolve>[2] = {},
    ) => (await resolve(project, { languages: scope }, run)).languages;

    expect(await languages({ mode: "project" })).toEqual(["fr-FR", "fr-CA", "de-DE", "ja-JP"]);
    expect(await languages({ mode: "only", locales: ["FR", "es-ES"] })).toEqual(["fr-FR", "fr-CA"]);
    expect(await languages({ mode: "only", locales: ["fr-CA"] })).toEqual(["fr-CA"]);
    expect(await languages({ mode: "except", locales: ["fr", "de-DE"] })).toEqual(["ja-JP"]);
    expect(await languages({ mode: "group", groupId: group!.id })).toEqual([
      "fr-FR",
      "fr-CA",
      "ja-JP",
    ]);
    expect(await languages({ mode: "except_group", groupId: group!.id })).toEqual(["de-DE"]);
    expect(
      await languages(
        { mode: "value", template: "{{ nodes.pick.locales }}" },
        { nodes: { pick: { locales: ["de-DE", "pt-BR"] } } },
      ),
    ).toEqual(["de-DE"]);
    // An empty value means every language, as an empty languages setting always has.
    expect(
      await languages(
        { mode: "value", template: "{{ nodes.pick.locales }}" },
        { nodes: { pick: { locales: "" } } },
      ),
    ).toEqual(["fr-FR", "fr-CA", "de-DE", "ja-JP"]);
  });

  it("reports a group that is gone or belongs to another workspace", async () => {
    const { project } = await setup();
    const other = await projectFixture.createStoredProjectFixture();
    const [foreign] = await db
      .insert(schema.workspaceLanguageGroups)
      .values({ organizationId: other.organization.id, name: "Theirs", locales: ["fr"] })
      .returning({ id: schema.workspaceLanguageGroups.id });

    for (const groupId of [foreign!.id, "not-a-group"]) {
      const result = await resolveWorkScope({
        organizationId: project.organizationId,
        projectId: project.id,
        scope: { ...EVERYTHING, languages: { mode: "group", groupId } },
      });
      expect(isErr(result) && result.error.code).toBe("language_group_not_found");
    }
  });
});

describe("resolveWorkScope strings", () => {
  it("leaves every string as whole files and counts visible strings and words", async () => {
    const { project, home, checkout } = await setup();
    await insertWorkKey(project, home, "home.title", { words: 3 });
    await insertWorkKey(project, home, "home.body", { text: "four words right here" });
    await insertWorkKey(project, home, "home.hidden", { isHidden: true, words: 50 });
    await insertWorkKey(project, checkout, "checkout.pay", { words: 2 });

    const work = await resolve(project, {});
    expect(work.stringIds).toBeNull();
    expect(work.counts).toEqual({ files: 3, languages: 4, strings: 3, words: 9 });
    expect(work.byFile[home.repositorySourceFileId]).toEqual({
      strings: 2,
      words: 7,
      stringIds: null,
    });
  });

  it("chooses strings missing a translation or an approval in a scope language", async () => {
    const { project, home } = await setup();
    const done = await insertWorkKey(project, home, "done");
    const draft = await insertWorkKey(project, home, "draft");
    const missingGerman = await insertWorkKey(project, home, "missing-german");
    const empty = await insertWorkKey(project, home, "empty");
    await insertWorkKey(project, home, "hidden", { isHidden: true });
    for (const locale of ["fr-FR", "de-DE"]) {
      await insertWorkTranslation(project, done, locale, "approved");
      await insertWorkTranslation(project, draft, locale, "draft");
    }
    await insertWorkTranslation(project, missingGerman, "fr-FR", "approved");
    await insertWorkTranslation(project, empty, "fr-FR", "draft", "  ");
    await insertWorkTranslation(project, empty, "de-DE", "approved");

    const languages = { mode: "only" as const, locales: ["fr-FR", "de-DE"] };
    const untranslated = await resolve(project, {
      languages,
      strings: { state: "untranslated" },
    });
    expect(untranslated.stringIds?.toSorted()).toEqual([missingGerman, empty].toSorted());
    expect(untranslated.counts.strings).toBe(2);

    const unapproved = await resolve(project, { languages, strings: { state: "unapproved" } });
    expect(unapproved.stringIds?.toSorted()).toEqual([draft, missingGerman, empty].toSorted());

    // Only French counts when the scope is French alone.
    const french = await resolve(project, {
      languages: { mode: "only", locales: ["fr-FR"] },
      strings: { state: "untranslated" },
    });
    expect(french.stringIds).toEqual([empty]);
  });

  it("chooses the strings the trigger's sync added or changed", async () => {
    const { project, home, checkout } = await setup();
    const changed = await insertWorkKey(project, home, "changed", {
      sourceChangedVersionId: home.sourceFileVersionId,
    });
    await insertWorkKey(project, home, "unchanged");
    const older = await insertWorkFile(project, "locales/older.json");
    await insertWorkKey(project, older, "older", {
      sourceChangedVersionId: older.sourceFileVersionId,
    });
    const trigger = {
      files: [home, checkout].map((file) => ({
        sourceFileId: file.sourceFileId,
        sourceFileVersionId: file.sourceFileVersionId,
      })),
    };

    const work = await resolve(
      project,
      { strings: { state: "all", changedInBatch: true } },
      { trigger },
    );
    expect(work.stringIds).toEqual([changed]);
    expect(work.byFile[home.repositorySourceFileId]?.stringIds).toEqual([changed]);

    // An older payload names one stored file; its versions stand in for the batch.
    const single = await resolve(
      project,
      { strings: { state: "all", changedInBatch: true } },
      { trigger: { sourceFileId: home.sourceFileId } },
    );
    expect(single.stringIds).toEqual([changed]);

    const noBatch = await resolve(project, { strings: { state: "all", changedInBatch: true } });
    expect(noBatch.stringIds).toEqual([]);
  });

  async function setupStoredTwice() {
    const { project } = await setup();
    const batchId = crypto.randomUUID();
    const claimId = crypto.randomUUID();
    const file = await insertWorkFile(project, "locales/twice.json", { workflowRunId: batchId });
    const versions = schema.repositorySourceFileVersions;
    const insertVersion = async (workflowRunId: string, automationBatchClaimId: string | null) => {
      const [version] = await db
        .insert(versions)
        .values({
          repositorySourceFileId: file.repositorySourceFileId,
          organizationId: project.organizationId,
          projectId: project.id,
          sourcePath: file.path,
          storedFileId: file.sourceFileId,
          workflowRunId,
          ingestState: "ingested",
          automationBatchClaimId,
        })
        .returning({ id: versions.id });
      return version!.id;
    };
    await db
      .update(versions)
      .set({ automationBatchClaimId: claimId })
      .where(eq(versions.id, file.sourceFileVersionId));
    const newest = await insertVersion(batchId, claimId);
    const otherBatch = await insertVersion(crypto.randomUUID(), null);
    const first = await insertWorkKey(project, file, "first", {
      sourceChangedVersionId: file.sourceFileVersionId,
    });
    const second = await insertWorkKey(project, file, "second", {
      sourceChangedVersionId: newest,
    });
    await insertWorkKey(project, file, "elsewhere", { sourceChangedVersionId: otherBatch });
    const changedStrings = async (batch: Record<string, unknown>) =>
      (
        await resolve(
          project,
          { strings: { state: "all", changedInBatch: true } },
          {
            trigger: {
              batch: { id: batchId, ...batch },
              files: [
                {
                  sourceFileId: file.sourceFileId,
                  sourceFileVersionId: newest,
                  repositorySourceFileId: file.repositorySourceFileId,
                },
              ],
            },
          },
        )
      ).stringIds?.toSorted();
    return { claimId, first, second, changedStrings };
  }

  it("counts every version of a file the batch stored twice in one claim, not only the newest", async () => {
    const { claimId, first, second, changedStrings } = await setupStoredTwice();

    expect(await changedStrings({ startRun: "batch", claimId })).toEqual(
      [first, second].toSorted(),
    );
    // A try against a past batch has no claim: every version of the batch counts.
    expect(await changedStrings({ startRun: "batch", claimId: null })).toEqual(
      [first, second].toSorted(),
    );
  });

  it("leaves out versions an earlier claim or run of the batch already handled", async () => {
    const { second, changedStrings } = await setupStoredTwice();

    // The earlier version was in another claim, whose run handled its strings.
    expect(await changedStrings({ startRun: "batch", claimId: crypto.randomUUID() })).toEqual(
      [second].toSorted(),
    );
    // A per-file run (or an older payload) counts only its own version.
    expect(await changedStrings({ startRun: "file", claimId: null })).toEqual([second]);
    expect(await changedStrings({})).toEqual([second]);
  });

  it("narrows by tags (all of) and key names (any of), joined by and", async () => {
    const { project, home, checkout } = await setup();
    const both = await insertWorkKey(project, home, "cta.buy", { tags: ["release-7", "cta"] });
    const one = await insertWorkKey(project, home, "cta.sell", { tags: ["release-7"] });
    const sameName = await insertWorkKey(project, checkout, "cta.buy", { tags: ["cta"] });

    expect(
      (await resolve(project, { strings: { state: "all", tags: ["release-7", "cta"] } })).stringIds,
    ).toEqual([both]);
    expect(
      (
        await resolve(project, { strings: { state: "all", keys: ["cta.buy", "cta.sell"] } })
      ).stringIds?.toSorted(),
    ).toEqual([both, one, sameName].toSorted());
    expect(
      (
        await resolve(project, {
          strings: { state: "all", tags: ["release-7"], keys: ["cta.buy"] },
        })
      ).stringIds,
    ).toEqual([both]);
    // Empty lists narrow nothing.
    expect(
      (await resolve(project, { strings: { state: "all", tags: [], keys: [] } })).stringIds,
    ).toBeNull();
  });
});

describe("planWorkUnits", () => {
  it("divides work by language, file, both or not at all", async () => {
    const { project, home, checkout } = await setup();
    await insertWorkKey(project, home, "a", { words: 2 });
    await insertWorkKey(project, checkout, "b", { words: 5 });
    const work = await resolve(project, {
      files: { mode: "patterns", patterns: ["locales/*.json"] },
      languages: { mode: "only", locales: ["fr-FR", "de-DE"] },
    });

    const all = planWorkUnits(work, "all");
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({
      key: "all",
      languages: ["fr-FR", "de-DE"],
      stringIds: null,
      strings: 2,
      words: 7,
    });
    // Several whole files are one job on their strings.
    expect(all[0]!.parts).toEqual([{ kind: "strings", files: work.files, stringIds: null }]);

    expect(planWorkUnits(work, "language").map((unit) => unit.key)).toEqual([
      "lang:fr-FR",
      "lang:de-DE",
    ]);
    const byFile = planWorkUnits(work, "file");
    expect(byFile.map((unit) => [unit.files[0]!.path, unit.words, unit.parts[0]!.kind])).toEqual([
      ["locales/checkout.json", 5, "file"],
      ["locales/home.json", 2, "file"],
    ]);
    expect(planWorkUnits(work, "file_and_language")).toHaveLength(4);
  });

  it("leaves out files and languages with nothing chosen", async () => {
    const { project, home } = await setup();
    const tagged = await insertWorkKey(project, home, "a", { tags: ["x"] });
    const work = await resolve(project, { strings: { state: "all", tags: ["x"] } });

    const units = planWorkUnits(work, "file");
    expect(units).toHaveLength(1);
    expect(units[0]).toMatchObject({ stringIds: [tagged], strings: 1 });
    expect(units[0]!.parts).toEqual([
      {
        kind: "strings",
        files: [work.files.find((file) => file.path === home.path)],
        stringIds: [tagged],
      },
    ]);
    expect(planWorkUnits({ ...work, languages: [] }, "all")).toEqual([]);
    expect(planWorkUnits({ ...work, stringIds: [], byFile: {} }, "language")).toEqual([]);
  });

  it("carries a unit above the limits of a job on chosen strings in several jobs", () => {
    const file = (index: number) => ({
      sourceFileId: `file_${index}`,
      repositorySourceFileId: `repo_${index}`,
      path: `f/${index}.json`,
      name: `${index}.json`,
    });
    const base = {
      projectId: "p",
      branch: "main",
      sourceLocale: "en",
      languages: ["fr-FR"],
      counts: { files: 0, languages: 1, strings: 0, words: 0 },
    };

    // 250 small whole files: three jobs of at most 100 files.
    const many = Array.from({ length: 250 }, (_, index) => file(index));
    const wholeFiles = planWorkUnits(
      {
        ...base,
        files: many,
        stringIds: null,
        byFile: Object.fromEntries(
          many.map((entry) => [
            entry.repositorySourceFileId,
            { strings: 10, words: 10, stringIds: null },
          ]),
        ),
      },
      "all",
    );
    expect(
      wholeFiles[0]!.parts.map((part) => (part.kind === "strings" ? part.files.length : 1)),
    ).toEqual([100, 100, 50]);

    // Whole files by string count: a file above the limit keeps a job of its own.
    const sized = planWorkUnits(
      {
        ...base,
        files: [file(1), file(2), file(3), file(4)],
        stringIds: null,
        byFile: {
          repo_1: { strings: 3000, words: 0, stringIds: null },
          repo_2: { strings: 3000, words: 0, stringIds: null },
          repo_3: { strings: 6000, words: 0, stringIds: null },
          repo_4: { strings: 1000, words: 0, stringIds: null },
        },
      },
      "all",
    );
    expect(
      sized[0]!.parts.map((part) =>
        part.kind === "file" ? part.file.name : part.files.map((entry) => entry.name),
      ),
    ).toEqual(["1.json", "3.json", ["2.json", "4.json"]]);

    // 12,000 chosen strings of one file: three jobs of at most 5,000.
    const ids = Array.from({ length: 12_000 }, (_, index) => `s${index}`);
    const chosen = planWorkUnits(
      {
        ...base,
        files: [file(1)],
        stringIds: ids,
        byFile: { repo_1: { strings: ids.length, words: 0, stringIds: ids } },
      },
      "all",
    );
    expect(
      chosen[0]!.parts.map((part) => (part.kind === "strings" ? part.stringIds?.length : 0)),
    ).toEqual([5000, 5000, 2000]);
  });

  it("plans a retry from what earlier jobs do not cover, not from positions", () => {
    const file = (index: number) => ({
      sourceFileId: `file_${index}`,
      repositorySourceFileId: `repo_${index}`,
      path: `f/${index}.json`,
      name: `${index}.json`,
    });
    const work = (ids: string[]) => ({
      projectId: "p",
      branch: "main",
      sourceLocale: "en",
      files: [file(1)],
      languages: ["fr-FR"],
      counts: { files: 1, languages: 1, strings: ids.length, words: 0 },
      stringIds: ids,
      byFile: { repo_1: { strings: ids.length, words: 0, stringIds: ids } },
    });
    const ids = Array.from({ length: 12_000 }, (_, index) => `s${index}`);
    const [first] = planWorkUnits(work(ids), "all");
    // The first attempt made jobs 0 and 1; job 0 then translated 3,000 of its strings.
    const covered = first!.parts
      .slice(0, 2)
      .flatMap((part) => (part.kind === "strings" ? (part.stringIds ?? []) : []));
    const left = ids.slice(3_000);
    const retry = work(left);
    const [unit] = planWorkUnits(retry, "all");
    // By position both new parts match an earlier job, and the last 2,000 strings get none.
    expect(unit!.parts).toHaveLength(2);

    const parts = uncoveredUnitParts(retry, unit!, {
      fileIds: new Set(),
      stringIds: new Set(covered),
    });
    expect(parts).toHaveLength(1);
    expect(parts[0]!.kind === "strings" ? parts[0]!.stringIds : null).toEqual(ids.slice(10_000));

    // A whole file an earlier job covers is left out.
    expect(
      uncoveredUnitParts(retry, unit!, { fileIds: new Set(["repo_1"]), stringIds: new Set() }),
    ).toEqual([]);
  });
});
