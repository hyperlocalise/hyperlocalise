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

import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { DEFAULT_WORKSPACE_AUTOMATION_MODEL } from "@/lib/agents/workspace-automation-types";
import { db, schema } from "@/lib/database/client";
import { err, ok } from "@/lib/primitives/result/results";

import { createWorkspaceToolsFixture, PROJECT } from "./workspace-tools.fixture";

const { lookupStringContextMock, resolveApiAuthContextFromSessionMock } = vi.hoisted(() => ({
  lookupStringContextMock: vi.fn(),
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/auth/workos-session")>()),
  resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
}));

vi.mock("@/lib/projects/string-context/project-string-context-service", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/projects/string-context/project-string-context-service")
  >()),
  lookupProjectFileStringRepositoryContext: lookupStringContextMock,
}));

const fixture = createWorkspaceToolsFixture();
const project = PROJECT.id;
const P = `/projects/${project}`;
const CAT = `${P}/files/detail/cat`;

const BRANCH = {
  id: "branch_1",
  name: "feature",
  title: null,
  isDefault: false,
  isProtected: false,
  status: "active",
  baseBranchId: "branch_0",
  fileCount: 1,
  keyCount: 2,
  mergedAt: null,
  lastSyncedAt: "2026-12-27T00:00:00.000Z",
};
const MAIN_BRANCH = {
  ...BRANCH,
  id: "branch_0",
  name: "main",
  isDefault: true,
  baseBranchId: null,
  lastSyncedAt: null,
};
const GLOSSARY = {
  id: "glossary_1",
  name: "Product",
  description: "",
  source: "native",
  sourceLocale: "en-US",
  localeCoverage: [],
  termCount: 0,
  projectCount: 0,
  updatedAt: "2026-12-01T00:00:00.000Z",
};
const RUN = {
  id: "run_1",
  trigger: "manual",
  status: "succeeded",
  segmentCount: 3,
  findingCount: 1,
  errorCount: 1,
  warningCount: 0,
  errorCode: null,
  summary: { byLocale: { "fr-FR": 1 }, byCheckType: { spelling: 1 } },
  startedAt: null,
  completedAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
};
const QA_SETTINGS = {
  cadence: "off",
  checks: {},
  scoring: {},
  lastRunAt: null,
  canRun: true,
  canManageSchedule: true,
};
const FINDING = {
  id: "finding_1",
  key: "hello",
  sourcePath: "en.json",
  targetLocale: "fr-FR",
  checkType: "spelling",
  severity: "error",
  message: "Unknown word",
  sourceText: "Hello",
  targetText: "Bonjuor",
};

beforeEach(() => fixture.reset());
afterEach(() => fixture.cleanup());

describe("workspace MCP tools", () => {
  it("names every new tool and says whether it writes", async () => {
    const { listTools } = await fixture.signIn();
    const tools = new Map((await listTools()).map((tool) => [tool.name, tool]));
    const hints = (name: string) => tools.get(name)?.annotations;

    for (const name of NEW_TOOLS) {
      expect(tools.get(name)?.title, name).toBeTruthy();
      expect(hints(name), name).toMatchObject({
        readOnlyHint: expect.any(Boolean),
        destructiveHint: expect.any(Boolean),
        openWorldHint: expect.any(Boolean),
      });
    }
    expect(hints("qa_report")).toMatchObject({ readOnlyHint: true, destructiveHint: false });
    expect(hints("create_branch")).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(hints("merge_branch")).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });

  it("says which organization it is connected to", async () => {
    const { call, context, initialize } = await fixture.signIn();
    const { name, slug } = context.organization;

    expect((await call("list_projects")).output).toMatchObject({ organization: { name, slug } });
    expect((await initialize()).instructions).toContain(`${JSON.stringify(name)} (${slug})`);
  });

  it("asks go-svc as the signed-in person, in their workspace only", async () => {
    fixture.answer(`GET ${P}/branches`, { branches: [BRANCH], canManage: false });
    const { call, context } = await fixture.signIn("member");

    expect(await call("branches", { project })).toMatchObject({
      isError: false,
      output: { branches: [{ name: "feature" }], canManage: false },
    });
    const person = { sub: context.user.workosUserId, org: context.organization.slug };
    expect(fixture.actedFor()).toEqual([person, person]);
  });

  it.each([
    ["their role", "forbidden", "You cannot manage branches"],
    ["a language they do not have", "locale_forbidden", "You cannot edit this language"],
  ])("passes on go-svc's refusal for %s", async (_reason, error, message) => {
    fixture.answer(`POST ${P}/branches`, { error, message }, 403);
    const { call } = await fixture.signIn("member");

    expect(await call("create_branch", { project, name: "feature" })).toEqual({
      isError: true,
      output: { error, message },
    });
  });

  it("does not find a project the person cannot open", async () => {
    fixture.answer("GET /projects", { projects: [PROJECT] });
    const { call } = await fixture.signIn("member");

    expect(await call("branches", { project: "project_secret" })).toMatchObject({
      isError: true,
      output: { error: "project_not_found" },
    });
  });

  it("finds a project by name, and refuses to guess between two of one name", async () => {
    fixture.answer("GET /projects", { projects: [PROJECT] });
    fixture.answer(`GET ${P}/branches`, { branches: [], canManage: true });
    const { call } = await fixture.signIn();
    expect(await call("branches", { project: "docs " })).toMatchObject({ isError: false });

    fixture.answer("GET /projects", {
      projects: [PROJECT, { ...PROJECT, id: "project_2" }].map((row) => ({
        ...row,
        identifier: null,
      })),
    });
    expect(await call("branches", { project: "docs" })).toMatchObject({
      isError: true,
      output: { error: "invalid_input" },
    });
  });

  it("says so when the workspace has no address", async () => {
    const { call, context } = await fixture.signIn();
    await db
      .update(schema.organizations)
      .set({ slug: null })
      .where(eq(schema.organizations.id, context.organization.localOrganizationId));

    expect(await call("branches", { project })).toMatchObject({
      isError: true,
      output: { error: "workspace_unavailable" },
    });
    expect(fixture.sent()).toEqual([]);
  });
});

describe("QA MCP tools", () => {
  it("starts a scan", async () => {
    fixture.answer(`POST ${P}/qa-reports`, { run: { ...RUN, status: "queued" } }, 202);
    const { call } = await fixture.signIn();
    expect((await call("qa_start", { project })).output).toEqual({
      runId: "run_1",
      status: "queued",
    });
  });

  it("reads the latest scan's findings, filtered", async () => {
    fixture.answer(`GET ${P}/qa-reports`, { reports: [RUN], settings: QA_SETTINGS });
    fixture.answer(`GET ${P}/qa-reports/run_1?locale=fr-FR&severity=error&limit=50`, {
      report: RUN,
      findings: [FINDING],
      total: 1,
    });
    const { call } = await fixture.signIn();

    expect((await call("qa_reports", { project })).output).toMatchObject({
      reports: [{ id: "run_1", byLocale: { "fr-FR": 1 } }],
      settings: { cadence: "off" },
    });
    expect(
      (await call("qa_report", { project, locale: "fr-FR", severity: "error" })).output,
    ).toMatchObject({ report: { id: "run_1" }, findings: [{ id: "finding_1" }], total: 1 });
  });

  it("ignores a finding only with a reason", async () => {
    fixture.answer("PATCH /qa-reports/findings/finding_1", { finding: FINDING });
    const { call } = await fixture.signIn();

    expect(
      await call("qa_review_finding", { finding: "finding_1", status: "ignored" }),
    ).toMatchObject({ isError: true, output: { error: "invalid_input" } });
    expect(fixture.sent()).toEqual([]);

    await call("qa_review_finding", {
      finding: "finding_1",
      status: "ignored",
      reason: "Brand name",
    });
    expect(fixture.sent()).toEqual([
      {
        method: "PATCH",
        path: "/qa-reports/findings/finding_1",
        body: { status: "ignored", reason: "Brand name" },
      },
    ]);
  });

  it("files issues for findings", async () => {
    fixture.answer(`POST ${P}/qa-reports/findings/promote`, {
      results: [
        { findingId: "a", issueId: "1", identifier: "DOCS-1", created: true },
        { findingId: "b", issueId: "2", identifier: "DOCS-2", created: false },
      ],
    });
    const { call } = await fixture.signIn();
    expect(
      (await call("qa_promote_findings", { project, findings: ["a", "b"] })).output,
    ).toMatchObject({ created: 1, linked: 1 });
  });

  it("changes one check and keeps the others", async () => {
    fixture.answer(`GET ${P}/qa-reports`, { reports: [], settings: QA_SETTINGS });
    fixture.answer(`PATCH ${P}/qa-reports/settings`, { settings: QA_SETTINGS });
    const { call } = await fixture.signIn();

    const { output } = await call("qa_update_settings", {
      project,
      checks: { spelling: { severity: "error" } },
    });
    expect(output.changed).toEqual(["spelling"]);
    const body = fixture.sent().at(-1)!.body as { checks: Record<string, unknown> };
    expect(Object.keys(body)).toEqual(["checks"]);
    expect(body.checks.spelling).toMatchObject({ severity: "error" });
    expect(body.checks.whitespace_only).toBeDefined();
  });

  it("checks a translation against the project's settings, saving nothing", async () => {
    // The QA settings route stays closed, as it is for someone the project is only shared with.
    fixture.answer(`GET ${P}`, {
      project: PROJECT,
      qaChecks: { ...QA_SETTINGS.checks, spelling: { enabled: false, severity: "warning" } },
      placeholderPatterns: ["%[A-Z]+%"],
    });
    fixture.answer(`GET ${P}/dictionaries/resolved?locale=fr-FR`, { words: ["Zorbl"] });
    fixture.answer("POST /internal/qa/validate-segment", {
      checks: [
        {
          id: "format-mismatch",
          category: "placeholder",
          status: "fail",
          message: "Missing {name}",
        },
      ],
    });
    const { call } = await fixture.signIn();

    const { output } = await call("validate_segment", {
      project,
      sourceText: "Hello {name}",
      targetText: "Bonjour",
      targetLocale: "fr-FR",
    });
    expect(output).toMatchObject({ blockingCount: 1, checks: [{ severity: "error" }] });
    expect(fixture.sent().find(({ method }) => method === "POST")?.body).toMatchObject({
      targetText: "Bonjour",
      acceptedWords: ["Zorbl"],
      placeholderPatterns: ["%[A-Z]+%"],
      modes: expect.not.arrayContaining(["spelling"]),
    });
  });

  it("checks a translation with its file's saved placeholder settings", async () => {
    fixture.answer(`GET ${P}`, { project: PROJECT, placeholderPatterns: ["%[A-Z]+%"] });
    fixture.answer(`GET ${P}/files/settings?sourcePath=en.json&kind=placeholder`, {
      settings: { messageFormat: "i18next", placeholderPatterns: ["\\$[a-z]+"] },
    });
    fixture.answer(`GET ${P}/dictionaries/resolved?locale=fr-FR`, { words: [] });
    fixture.answer("POST /internal/qa/validate-segment", { checks: [] });
    const { call } = await fixture.signIn();
    const segment = {
      project,
      sourcePath: "en.json",
      sourceText: "Hello",
      targetText: "Bonjour",
      targetLocale: "fr-FR",
    };
    const sentCheck = () => fixture.sent().findLast(({ method }) => method === "POST")?.body;

    await call("validate_segment", segment);
    expect(sentCheck()).toMatchObject({
      messageFormat: "i18next",
      placeholderPatterns: ["\\$[a-z]+"],
    });
    await call("validate_segment", { ...segment, messageFormat: "icu" });
    expect(sentCheck()).toMatchObject({ messageFormat: "icu" });
  });

  it("does not check a translation in a project the person cannot open", async () => {
    fixture.answer("GET /projects", { projects: [] });
    const { call } = await fixture.signIn("member");
    const result = await call("validate_segment", {
      project: "project_secret",
      sourceText: "Hello",
      targetText: "Bonjour",
      targetLocale: "fr-FR",
    });
    expect(result).toMatchObject({ isError: true, output: { error: "project_not_found" } });
    expect(fixture.sent().some(({ path }) => path.startsWith("/internal/"))).toBe(false);
  });

  it("looks up terms from the project's source locale", async () => {
    const concordance = { glossaryTerms: [], translationMemoryMatches: [] };
    fixture.answer(`POST ${CAT}/concordance`, { concordance });
    const { call } = await fixture.signIn();
    expect(
      (await call("concordance", { project, sourceText: "Hello", targetLocale: "fr-FR" })).output,
    ).toEqual(concordance);
    expect(fixture.sent()[0]?.body).toEqual({
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Hello",
    });
  });
});

describe("saved values and long lists in MCP tools", () => {
  it("says why a guideline file could not be read", async () => {
    const document = {
      id: "document_1",
      title: "Brand",
      filename: "brand.pdf",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    fixture.answer("GET /guidelines/documents?limit=200", {
      guidelineDocuments: [
        { ...document, status: "failed", errorCode: "encrypted" },
        { ...document, id: "document_2", status: "ready" },
      ],
    });
    fixture.answer("GET /guidelines/documents/assignments", { assignments: [] });
    const { call } = await fixture.signIn();

    expect((await call("guidelines")).output).toMatchObject({
      documents: [
        { id: "document_1", status: "failed", errorCode: "encrypted" },
        { id: "document_2", status: "ready", errorCode: null },
      ],
    });
  });

  it("keeps the issue template settings a change leaves out", async () => {
    const templateConfig = {
      defaultTemplateKey: "bug",
      assigneeByTemplate: [{ templateKey: "bug", userId: "user_1", assignable: true }],
    };
    fixture.answer(`GET ${P}/issue-sheet/template-config`, { templateConfig });
    fixture.answer(`PUT ${P}/issue-sheet/template-config`, { templateConfig });
    const { call } = await fixture.signIn();
    const saved = () => fixture.sent().findLast(({ method }) => method === "PUT")?.body;

    await call("update_issue_templates", { project, defaultTemplate: "task" });
    expect(saved()).toEqual({
      defaultTemplateKey: "task",
      assigneeByTemplate: { bug: "user_1" },
    });
    await call("update_issue_templates", { project, assignees: {} });
    expect(saved()).toEqual({ defaultTemplateKey: "bug", assigneeByTemplate: {} });
  });

  it("turns off the tools of a skill it removes, and no others", async () => {
    const automation = {
      id: "automation_1",
      name: "Weekly check",
      status: "active",
      kind: "agent",
      instructions: "Check the site",
      model: DEFAULT_WORKSPACE_AUTOMATION_MODEL,
      projectId: null,
      triggerConfig: { mode: "manual" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        slack: { enabled: true, channelId: "C1" },
        webSearch: { enabled: true },
        semrush: { enabled: true },
      },
      skillIds: ["post-to-slack", "research-web"],
      configVersion: 3,
    };
    fixture.answer("GET /automations/automation_1", { automation, recentRuns: [] });
    fixture.answer("PATCH /automations/automation_1", { automation });
    const { call } = await fixture.signIn();

    const result = await call("update_automation", {
      id: "automation_1",
      skills: ["research-web"],
    });
    expect(result.isError).toBe(false);
    const body = fixture.sent().at(-1)?.body as {
      toolConfig: Record<string, { enabled: boolean } | undefined>;
    };
    expect(body).toMatchObject({ skillIds: ["research-web"] });
    expect(body.toolConfig.slack?.enabled ?? false).toBe(false);
    expect(body.toolConfig.webSearch?.enabled).toBe(true);
    expect(body.toolConfig.semrush?.enabled).toBe(true);
  });

  it("keeps the repository when one GitHub skill replaces another", async () => {
    const repositoryTarget = { kind: "github", githubInstallationRepositoryId: "repository_1" };
    const automation = {
      id: "automation_1",
      name: "Weekly check",
      status: "active",
      kind: "agent",
      instructions: "Check the changes",
      model: DEFAULT_WORKSPACE_AUTOMATION_MODEL,
      projectId: null,
      triggerConfig: { mode: "manual" },
      repositoryTarget,
      toolConfig: { github: { enabled: true, mode: "agent" } },
      skillIds: ["review-translation-changes"],
      configVersion: 3,
    };
    fixture.answer("GET /automations/automation_1", { automation, recentRuns: [] });
    fixture.answer("PATCH /automations/automation_1", { automation });
    const { call } = await fixture.signIn();

    const result = await call("update_automation", {
      id: "automation_1",
      skills: ["summarize-localisation-changes"],
    });
    expect(result.isError).toBe(false);
    expect(fixture.sent().at(-1)?.body).toMatchObject({
      skillIds: ["summarize-localisation-changes"],
      repositoryTarget,
      toolConfig: { github: { enabled: true } },
    });
  });

  it("lists automations past the first page", async () => {
    const automations = Array.from({ length: 101 }, (_, index) => ({
      id: `automation_${index}`,
      name: `Automation ${index}`,
    }));
    fixture.answer("GET /automations?limit=100&offset=0", {
      automations: automations.slice(0, 100),
    });
    fixture.answer("GET /automations?limit=100&offset=100", {
      automations: automations.slice(100),
    });
    const { call } = await fixture.signIn();
    expect((await call("automations")).output.automations).toHaveLength(101);
  });

  it("finds a dictionary that is not on the first page", async () => {
    const page = Array.from({ length: 100 }, (_, index) => ({
      id: `dictionary_${index}`,
      name: `Dictionary ${index}`,
    }));
    fixture.answer("GET /dictionaries?limit=100&offset=0", { dictionaries: page, total: 101 });
    fixture.answer("GET /dictionaries?limit=100&offset=100", {
      dictionaries: [{ id: "dictionary_last", name: "Brand words" }],
      total: 101,
    });
    const { call } = await fixture.signIn();
    const { output } = await call("dictionaries");
    expect(output.dictionaries).toHaveLength(101);
    await call("dictionary", { id: "Brand words" });
    expect(fixture.sent().at(-1)?.path).toContain("dictionary_last");
  });
});

describe("branch MCP tools", () => {
  it("changes a branch's title", async () => {
    fixture.answer(`PATCH ${P}/branches/feature`, { branch: BRANCH });
    const { call } = await fixture.signIn();
    expect(await call("update_branch", { project, branch: "feature", title: null })).toMatchObject({
      isError: false,
      output: { branch: { name: "feature" } },
    });
    expect(fixture.sent()).toEqual([
      { method: "PATCH", path: `${P}/branches/feature`, body: { title: null } },
    ]);
  });

  describe.each([
    {
      tool: "create_branch",
      args: { name: "feature", title: "New" },
      path: `${P}/branches`,
      body: { name: "feature", title: "New" },
      done: BRANCH,
      running: "branch_create_running",
    },
    {
      tool: "sync_branch",
      args: { branch: "feature" },
      path: `${P}/branches/feature/sync`,
      body: { strategy: "use_base" },
      done: BRANCH,
      running: "branch_sync_running",
    },
    {
      tool: "merge_branch",
      args: { branch: "feature", strategy: "use_branch" },
      path: `${P}/branches/feature/merge`,
      body: { strategy: "use_branch" },
      // The branch merged into.
      done: MAIN_BRANCH,
      running: "branch_merge_running",
    },
  ])("$tool", ({ tool, args, path, body, done, running }) => {
    const operation = { id: "op_1", type: "branch", status: "queued", result: null, error: null };

    it("waits for work that runs in the background", async () => {
      fixture.answer(`POST ${path}`, { operation }, 202);
      fixture.answer("GET /operations/op_1", {
        operation: {
          ...operation,
          status: "succeeded",
          result: { branch: { id: done.id, name: done.name } },
        },
      });
      fixture.answer(`GET ${P}/branches`, { branches: [MAIN_BRANCH, BRANCH], canManage: true });
      const { call } = await fixture.signIn();
      expect(await call(tool, { project, ...args })).toEqual({
        isError: false,
        output: { branch: done },
      });
      expect(fixture.sent()).toEqual([
        { method: "POST", path, body },
        { method: "GET", path: "/operations/op_1", body: undefined },
        { method: "GET", path: `${P}/branches`, body: undefined },
      ]);
    });

    it("reports finished work when the branches cannot be listed", async () => {
      const branch = { id: done.id, name: done.name };
      fixture.answer(
        `POST ${path}`,
        { operation: { ...operation, status: "succeeded", result: { branch } } },
        202,
      );
      fixture.answer(`GET ${P}/branches`, { error: "unavailable", message: "Try later" }, 503);
      const { call } = await fixture.signIn();
      expect(await call(tool, { project, ...args })).toEqual({
        isError: false,
        output: { branch },
      });
    });

    it("takes the answer of work that was done in the request", async () => {
      fixture.answer(`POST ${path}`, { branch: done });
      fixture.answer(`GET ${P}/branches`, { branches: [MAIN_BRANCH, BRANCH], canManage: true });
      const { call } = await fixture.signIn();
      expect(await call(tool, { project, ...args })).toEqual({
        isError: false,
        output: { branch: done },
      });
    });

    it("sends the same idempotency key when the call is repeated", async () => {
      fixture.answer(`POST ${path}`, { branch: done });
      const { call } = await fixture.signIn();
      await Promise.all([call(tool, { project, ...args }), call(tool, { project, ...args })]);
      const keys = vi
        .mocked(globalThis.fetch)
        .mock.calls.map(([, init]) => new Headers(init?.headers).get("Idempotency-Key"))
        .filter((key) => key !== null);
      expect(keys).toEqual([expect.stringMatching(/^mcp:[0-9a-f]{64}$/), keys[0]]);
    });

    it("passes on why it failed", async () => {
      const failure = { error: "forbidden", message: "You cannot manage branches" };
      fixture.answer(`POST ${path}`, failure, 403);
      const { call } = await fixture.signIn();
      expect(await call(tool, { project, ...args })).toEqual({ isError: true, output: failure });
    });

    it("says that the work may go on when its progress cannot be read", async () => {
      fixture.answer(`POST ${path}`, { operation }, 202);
      fixture.answer("GET /operations/op_1", { error: "forbidden", message: "No access" }, 403);
      const { call } = await fixture.signIn();
      expect(await call(tool, { project, ...args })).toMatchObject({
        isError: true,
        output: { error: running },
      });
    });

    it("reports finished work when listing the branches stalls until the limit", async () => {
      const branch = { id: done.id, name: done.name };
      fixture.answer(
        `POST ${path}`,
        { operation: { ...operation, status: "succeeded", result: { branch } } },
        202,
      );
      const { call } = await fixture.signIn();
      const goSvc = globalThis.fetch;
      vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
        (init?.method ?? "GET") === "GET" && new Request(input).url.endsWith(`${P}/branches`)
          ? new Promise((_, reject) => {
              init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
            })
          : goSvc(input, init),
      );
      const timeout = AbortSignal.timeout.bind(AbortSignal);
      const spy = vi
        .spyOn(AbortSignal, "timeout")
        .mockImplementation((ms) => timeout(ms === 240_000 ? 100 : ms));
      try {
        expect(await call(tool, { project, ...args })).toEqual({
          isError: false,
          output: { branch },
        });
      } finally {
        spy.mockRestore();
      }
    });

    it("stops waiting before the route is stopped", async () => {
      fixture.answer(`POST ${path}`, { operation }, 202);
      const { call } = await fixture.signIn();
      const timeout = AbortSignal.timeout.bind(AbortSignal);
      const spy = vi
        .spyOn(AbortSignal, "timeout")
        .mockImplementation((ms) => timeout(ms === 240_000 ? 100 : ms));
      try {
        expect(await call(tool, { project, ...args })).toMatchObject({
          isError: true,
          output: { error: running },
        });
      } finally {
        spy.mockRestore();
      }
    });
  });

  it("counts what a merge would change", async () => {
    fixture.answer(`GET ${P}/branches/feature/merge`, {
      changes: [{ kind: "added" }, { kind: "added" }, { kind: "conflicted" }],
    });
    const { call } = await fixture.signIn();
    expect((await call("branch_changes", { project, branch: "feature" })).output).toEqual({
      added: 2,
      changed: 0,
      conflicted: 1,
      removed: 0,
    });
  });

  it("deletes a branch", async () => {
    fixture.answer(`DELETE ${P}/branches/feature`);
    const { call } = await fixture.signIn();
    expect((await call("delete_branch", { project, branch: "feature" })).output).toEqual({
      deleted: true,
      name: "feature",
    });
  });
});

describe("project and glossary MCP tools", () => {
  it("creates a project, but not into its own source locale", async () => {
    fixture.answer("POST /projects", { project: PROJECT }, 201);
    const { call } = await fixture.signIn();

    expect(
      await call("create_project", {
        name: "Docs",
        sourceLocale: "en-US",
        targetLocales: ["en-us"],
      }),
    ).toMatchObject({ isError: true, output: { error: "invalid_input" } });
    expect(fixture.sent()).toEqual([]);

    const body = { name: "Docs", sourceLocale: "en-US", targetLocales: ["fr-FR"] };
    expect((await call("create_project", body)).output).toMatchObject({
      project: { id: project },
      alreadyCreated: false,
    });
    expect(fixture.sent()).toEqual([{ method: "POST", path: "/projects", body }]);
  });

  it("sends only what changes in a project", async () => {
    fixture.answer(`PATCH ${P}`, { project: PROJECT });
    const { call } = await fixture.signIn();

    expect((await call("update_project", { id: project, name: "Docs" })).output.changed).toEqual(
      [],
    );
    expect(fixture.sent()).toEqual([]);

    await call("update_project", {
      id: project,
      name: "Docs",
      addLocales: ["de-DE"],
      active: false,
    });
    expect(fixture.sent()).toEqual([
      { method: "PATCH", path: P, body: { active: false, targetLocales: ["fr-FR", "de-DE"] } },
    ]);
  });

  it("keeps a project's last target locale", async () => {
    const { call } = await fixture.signIn();
    expect(await call("update_project", { id: project, removeLocales: ["fr-FR"] })).toMatchObject({
      isError: true,
      output: { error: "invalid_input" },
    });
  });

  it("creates a template without a project only when it names the languages", async () => {
    const { call } = await fixture.signIn();
    const refused = await call("create_project_template", { name: "Apps" });
    expect(refused).toMatchObject({ isError: true, output: { error: "invalid_input" } });
    expect(fixture.sent()).toEqual([]);

    const languages = { sourceLocale: "en-US", targetLocales: ["fr-FR"] };
    await call("create_project_template", { name: "Apps", ...languages });
    expect(fixture.sent().at(-1)?.body).toEqual({ name: "Apps", ...languages });
  });

  it("creates a glossary for a project", async () => {
    fixture.answer("POST /glossaries", { glossary: GLOSSARY }, 201);
    const { call } = await fixture.signIn();
    await call("create_glossary", { name: "Product", sourceLocale: "en-US", projects: [project] });
    expect(fixture.sent()).toEqual([
      {
        method: "POST",
        path: "/glossaries",
        body: { name: "Product", sourceLocale: "en-US", projectIds: [project] },
      },
    ]);
  });

  it("renames a glossary and attaches a project", async () => {
    fixture.answer("GET /glossaries/glossary_1", { glossary: GLOSSARY });
    fixture.answer("GET /glossaries/glossary_1/projects", { projects: [] });
    fixture.answer("POST /glossaries/glossary_1/projects", {
      projects: [{ projectId: project, projectName: "Docs" }],
    });
    fixture.answer("PATCH /glossaries/glossary_1", { glossary: GLOSSARY });
    const { call } = await fixture.signIn();

    expect(
      (await call("update_glossary", { id: "glossary_1", name: "Brand", addProjects: [project] }))
        .output,
    ).toMatchObject({
      projects: [{ projectId: project, projectName: "Docs" }],
      changed: ["name", "projects"],
    });
    expect(fixture.sent()).toContainEqual({
      method: "PATCH",
      path: "/glossaries/glossary_1",
      body: { name: "Brand" },
    });
  });
});

describe("string and file MCP tools", () => {
  const sourcePath = "en.json";

  it("reports each string a status change could not reach", async () => {
    fixture.answer(
      `PATCH ${CAT}/translations/status`,
      { error: "cat_segment_locked", message: "Locked" },
      409,
    );
    const { call } = await fixture.signIn();
    expect(
      (
        await call("bulk_update_status", {
          project,
          sourcePath,
          targetLocale: "fr-FR",
          externalStringIds: ["a", "b"],
          status: "approved",
        })
      ).output,
    ).toEqual({
      updatedCount: 0,
      failed: ["a", "b"].map((externalStringId) => ({
        externalStringId,
        error: "cat_segment_locked",
        message: "Locked",
      })),
    });
  });

  it.each([
    [
      "set_string_hidden",
      { externalStringIds: ["a"], isHidden: true },
      "/strings/hidden",
      { updatedCount: 1, isHidden: true },
    ],
    [
      "set_string_tags",
      { externalStringIds: ["a"], addTags: ["ui"] },
      "/strings/tags",
      { updatedCount: 1, segments: [{ externalStringId: "a", tags: ["ui"] }] },
    ],
  ])("%s", async (tool, args, path, answer) => {
    fixture.answer(`POST ${CAT}${path}`, answer);
    const { call } = await fixture.signIn();
    expect(await call(tool, { project, sourcePath, ...args })).toEqual({
      isError: false,
      output: answer,
    });
    expect(fixture.sent()[0]?.body).toMatchObject({ sourcePath, ...args });
  });

  it("saves source text with its outer spaces", async () => {
    const { call } = await fixture.signIn();
    const string = { project, sourcePath, externalStringId: "a" };
    await call("set_source_text", { ...string, sourceText: " and " });
    expect(fixture.sent().at(-1)?.body).toMatchObject({ sourceText: " and " });
  });

  describe("an import", () => {
    const upload = { project, sourcePath, locale: "fr-FR", filename: "fr.json", content: "{}" };
    const IMPORTS = `${P}/files/translations/import`;
    const record = (state: Record<string, unknown>) => ({
      import: {
        id: "file_1",
        filename: "fr.json",
        sourcePath,
        locale: "fr-FR",
        importStatus: "needs_review",
        state,
      },
    });

    it("replaces approved and source-equal text only when asked to", async () => {
      fixture.answer(`POST ${IMPORTS}`, { import: { id: "file_1" } }, 202);
      const { call } = await fixture.signIn();

      await call("import_translations", upload);
      await call("import_translations", {
        ...upload,
        overwriteApproved: true,
        allowEqualToSource: true,
      });

      const [plain, allowed] = fixture.sent().map(({ body }) => body);
      expect(plain).not.toHaveProperty("overwriteApproved");
      expect(plain).not.toHaveProperty("allowEqualToSource");
      expect(allowed).toMatchObject({ overwriteApproved: true, allowEqualToSource: true });
    });

    it("passes on go-svc's refusal to somebody who may not approve", async () => {
      const refusal = { error: "overwrite_approved_forbidden", message: "You cannot approve" };
      fixture.answer(`POST ${IMPORTS}`, refusal, 403);
      const { call } = await fixture.signIn("member");

      expect(await call("import_translations", { ...upload, overwriteApproved: true })).toEqual({
        isError: true,
        output: refusal,
      });
    });

    it("says how many strings it skipped, which ones and why", async () => {
      fixture.answer(
        `GET ${IMPORTS}/file_1`,
        record({
          status: "imported",
          imported: 982,
          empty: 0,
          unmatched: 0,
          keptApproved: 1,
          equalToSource: 2,
          skippedKeys: { keptApproved: ["title"], equalToSource: ["help", "timezone"] },
        }),
      );
      const { call } = await fixture.signIn();

      expect((await call("get_import", { project, importId: "file_1" })).output).toEqual({
        importId: "file_1",
        sourcePath,
        locale: "fr-FR",
        status: "imported",
        imported: 982,
        unchanged: 0,
        skippedCount: 3,
        skipped: [
          {
            reason: "keptApproved",
            message: expect.stringContaining("overwriteApproved"),
            count: 1,
            keys: ["title"],
          },
          {
            reason: "equalToSource",
            message: expect.stringContaining("allowEqualToSource"),
            count: 2,
            keys: ["help", "timezone"],
          },
        ],
      });
    });

    it.each([
      [{ status: "importing" }, { status: "importing" }],
      [
        { status: "failed", error: "file_not_utf8" },
        { status: "failed", error: "file_not_utf8" },
      ],
    ])("reports %j", async (state, output) => {
      fixture.answer(`GET ${IMPORTS}/file_1`, record(state));
      const { call } = await fixture.signIn();
      expect((await call("get_import", { project, importId: "file_1" })).output).toMatchObject(
        output,
      );
    });
  });

  it("exports strings with their IDs and review status", async () => {
    const { call } = await fixture.signIn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const path = new URL(new Request(input).url).pathname;
        if (path.endsWith("/queue")) {
          return Response.json({
            contentEditorQueue: {
              segments: [
                { externalStringId: "id_1", key: "+more", sourceText: "More" },
                { externalStringId: "id_2", key: "less", sourceText: "Less" },
              ],
              pagination: { hasMore: false },
            },
          });
        }
        if (path.endsWith("/targets")) {
          return Response.json({
            targets: [
              {
                externalStringId: "id_1",
                sourcePath,
                targets: { "fr-FR": { text: "Plus", status: "needs_review" } },
              },
              { externalStringId: "id_2", sourcePath, targets: { "fr-FR": null } },
            ],
          });
        }
        if (path.endsWith("/serialize")) return new Response("key,target_text");
        return Response.json({ project: PROJECT });
      }),
    );

    expect(
      (
        await call("export_editor_strings", {
          project,
          sourcePath,
          targetLocale: "fr-FR",
          format: "csv",
        })
      ).output,
    ).toMatchObject({
      rowCount: 2,
      strings: [
        { id: "id_1", key: "+more", sourcePath, status: "needs_review" },
        { id: "id_2", key: "less", sourcePath, status: null },
      ],
    });
  });

  it("undoes an operation in the file and locale it was read from", async () => {
    const { call } = await fixture.signIn();
    await call("undo_operation", {
      project,
      operationId: "operation_1",
      sourcePath,
      targetLocale: "fr-FR",
    });
    const { path } = fixture.sent().at(-1)!;
    expect(path).toContain("/operations/operation_1/undo?");
    expect(new URL(path, "http://localhost").searchParams.get("targetLocale")).toBe("fr-FR");
    expect(new URL(path, "http://localhost").searchParams.get("sourcePath")).toBe(sourcePath);
  });

  it("reads where a string appears", async () => {
    fixture.answer(`POST ${CAT}/visual-context`, { visualContext: { screenshots: [] } });
    fixture.answer(`POST ${P}/files/string-context`, {
      stringContext: { summary: "The page title", cached: true },
    });
    const { call } = await fixture.signIn();
    const string = { project, sourcePath };
    expect((await call("get_visual_context", { ...string, externalStringId: "a" })).output).toEqual(
      {
        screenshots: [],
      },
    );
    expect(
      (await call("find_string_context", { ...string, key: "title", text: "Docs" })).output,
    ).toMatchObject({ summary: "The page title" });
  });

  describe("when go-svc leaves a string's context to the app", () => {
    const args = { project, sourcePath, key: "title", text: "Docs" };

    beforeEach(() => {
      lookupStringContextMock.mockReset();
      fixture.answer(
        `POST ${P}/files/string-context`,
        { error: "string_context_deferred", message: "Stays on the Hono route" },
        501,
      );
    });

    it("looks it up in the repositories as the signed-in person", async () => {
      lookupStringContextMock.mockResolvedValue(
        ok({ summary: "The page title", cached: false, results: [] }),
      );
      const { call, context } = await fixture.signIn();

      expect(await call("find_string_context", args)).toEqual({
        isError: false,
        output: { summary: "The page title", cached: false },
      });
      expect(lookupStringContextMock).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: context.organization.localOrganizationId,
          projectId: project,
          sourcePath,
          key: "title",
          text: "Docs",
          localUserId: context.user.localUserId,
          membershipRole: "admin",
        }),
      );
    });

    it("says why there is none", async () => {
      lookupStringContextMock.mockResolvedValue(
        err({ code: "repository_not_enabled", message: "Connect a repository first." }),
      );
      const { call } = await fixture.signIn();

      expect(await call("find_string_context", args)).toEqual({
        isError: true,
        output: { error: "repository_not_enabled", message: "Connect a repository first." },
      });
    });

    it("refuses somebody who may not run AI actions", async () => {
      const { call } = await fixture.signIn("member");

      expect((await call("find_string_context", args)).output).toMatchObject({
        error: "forbidden",
      });
      expect(lookupStringContextMock).not.toHaveBeenCalled();
    });
  });
});

const NEW_TOOLS = [
  "assign_guideline",
  "automation",
  "automation_skills",
  "automations",
  "branch_changes",
  "branches",
  "bulk_queries",
  "bulk_update_status",
  "concordance",
  "create_automation",
  "create_branch",
  "create_dictionary",
  "create_glossary",
  "create_issue_column",
  "create_project",
  "create_project_template",
  "delete_automation",
  "delete_branch",
  "delete_issue_column",
  "delete_tm_segment_record",
  "dictionaries",
  "dictionary",
  "editor_behavior",
  "export_editor_strings",
  "file_settings",
  "find_string_context",
  "get_import",
  "get_tm_segment",
  "get_visual_context",
  "guidelines",
  "import_queries",
  "import_translations",
  "issue_columns",
  "issue_templates",
  "list_activity_logs",
  "list_revisions",
  "merge_branch",
  "project_templates",
  "qa_promote_findings",
  "qa_report",
  "qa_reports",
  "qa_review_finding",
  "qa_start",
  "qa_update_settings",
  "resolve_comment",
  "restore_revision",
  "set_segment_design_url",
  "set_source_text",
  "set_string_hidden",
  "set_string_locked",
  "set_string_max_length",
  "set_string_tags",
  "sync_branch",
  "translate_file",
  "translation_memories",
  "translation_memory",
  "unassign_guideline",
  "undo_operation",
  "update_automation",
  "update_branch",
  "update_dictionary",
  "update_editor_behavior",
  "update_glossary",
  "update_issue_column",
  "update_issue_templates",
  "update_project",
  "update_tm_segment",
  "update_translation_memory_entry",
  "upload_guideline",
  "upload_visual_context",
  "use_translation_as_source",
  "validate_segment",
];
