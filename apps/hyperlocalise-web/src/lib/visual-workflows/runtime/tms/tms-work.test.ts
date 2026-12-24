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
import JSZip from "jszip";
import { describe, expect, it } from "vite-plus/test";

import { LokaliseApiClient } from "@/lib/providers/adapters/lokalise/lokalise-api";
import { PhraseTmsApiClient } from "@/lib/providers/adapters/phrase/phrase-tms-api";
import { SmartlingApiClient } from "@/lib/providers/adapters/smartling/smartling-api";

import { LokaliseWork } from "./lokalise-work";
import { PhraseWork } from "./phrase-work";
import { SmartlingWork } from "./smartling-work";
import type { TmsJobRequest } from "./tms-work";

type Call = { method: string; path: string; query: URLSearchParams; init: RequestInit };
type Reply = (call: Call) => unknown;

/** Answers `METHOD /path` from the table, and keeps every request. */
function fakeTms(routes: Record<string, Reply>) {
  const calls: Call[] = [];
  const fetchFn = (async (url: string | URL, init: RequestInit = {}) => {
    const { pathname, searchParams } = new URL(url);
    const call = { method: init.method ?? "GET", path: pathname, query: searchParams, init };
    calls.push(call);
    const reply = routes[`${call.method} ${pathname}`];
    if (!reply) return Response.json({ missing: `${call.method} ${pathname}` }, { status: 404 });
    const body = reply(call);
    return body instanceof Uint8Array
      ? new Response(new Uint8Array(body))
      : body instanceof Response
        ? body
        : Response.json(body);
  }) as typeof fetch;
  const sent = (key: string) => calls.filter((call) => `${call.method} ${call.path}` === key);
  const json = (key: string) => JSON.parse(sent(key)[0]?.init.body as string);
  return { fetchFn, sent, json };
}

const request: TmsJobRequest = {
  file: {
    path: "locales/en/home.json",
    format: "json",
    contentType: "application/json",
    content: new TextEncoder().encode('{"title":"Welcome"}'),
  },
  languageIds: ["fr", "de"],
  title: "Home page",
  description: "",
  dueAt: new Date("2026-05-01T17:00:00.000Z"),
  assigneeIds: [],
};

describe("SmartlingWork", () => {
  const JOBS = "/jobs-api/v3/projects/p1/jobs";
  const FILE = "/files-api/v2/projects/p1/file";
  const ok = (data: unknown, code = "SUCCESS") => ({ response: { code, data } });
  const job = (jobStatus: string) => ({
    translationJobUid: "job1",
    jobName: "Home page",
    jobStatus,
    targetLocaleIds: ["fr", "de"],
    dueDate: "2026-05-01T17:00:00Z",
  });
  const routes = {
    "POST /auth-api/v2/authenticate": () =>
      ok({ accessToken: "token", refreshToken: "refresh", expiresIn: 3600 }),
    [`POST ${FILE}`]: () => ok({}, "ACCEPTED"),
    [`GET ${FILE}/status`]: () => ok({ fileUri: "locales/en/home.json", items: [] }),
    [`GET ${JOBS}`]: () => ok({ items: [], totalCount: 0 }),
    [`POST ${JOBS}`]: () => ok(job("AWAITING_AUTHORIZATION")),
    [`POST ${JOBS}/job1/file/add`]: () => ok({ processUid: "proc1" }, "ACCEPTED"),
    [`GET ${JOBS}/job1/processes/proc1`]: () => ok({ processState: "COMPLETED" }),
    [`POST ${JOBS}/job1/authorize`]: () => ok(null),
  };
  const open = (extra: Record<string, Reply> = {}) => {
    const tms = fakeTms({ ...routes, ...extra });
    const client = new SmartlingApiClient({
      credentials: { userIdentifier: "user", userSecret: "secret", accountUid: "account" },
      fetchFn: tms.fetchFn,
    });
    return { tms, work: new SmartlingWork(client, "p1") };
  };

  it("sends the file, opens a job with it and starts the job", async () => {
    const { tms, work } = open();

    expect(await work.createJob(request)).toEqual({ jobIds: ["job1"] });
    expect(tms.json(`POST ${JOBS}`)).toEqual({
      jobName: "Home page",
      targetLocaleIds: ["fr", "de"],
      dueDate: "2026-05-01T17:00:00.000Z",
    });
    expect(tms.json(`POST ${JOBS}/job1/file/add`)).toEqual({
      fileUri: "locales/en/home.json",
      targetLocaleIds: ["fr", "de"],
      moveEnabled: false,
    });
    const [authorize] = tms.sent(`POST ${JOBS}/job1/authorize`);
    // Smartling uses each language's default workflow only when the request has no body.
    expect(authorize?.init.body).toBeUndefined();
  });

  it("adds the time to a name the project already has", async () => {
    const { tms, work } = open({
      [`GET ${JOBS}`]: () => ok({ items: [job("COMPLETED")], totalCount: 1 }),
    });

    await work.createJob(request);

    expect(tms.json(`POST ${JOBS}`).jobName).toMatch(/^Home page \(\d{4}-\d\d-\d\d .+\)$/);
  });

  it("names the job that is left behind when it can't start", async () => {
    const { work } = open({
      [`POST ${JOBS}/job1/authorize`]: () =>
        Response.json(
          { response: { code: "VALIDATION_ERROR", errors: [{ message: "No workflow" }] } },
          { status: 400 },
        ),
    });

    await expect(work.createJob(request)).rejects.toMatchObject({
      code: "smartling_job_incomplete",
      message: expect.stringContaining("job1"),
    });
  });

  it.each([
    ["IN_PROGRESS", "open"],
    ["COMPLETED", "done"],
    ["CLOSED", "done"],
    ["CANCELLED", "cancelled"],
  ])("a job that is %s is %s", async (status, state) => {
    const { work } = open({ [`GET ${JOBS}/job1`]: () => ok(job(status)) });

    expect(await work.getJobs(["job1"])).toMatchObject([{ jobId: "job1", state }]);
  });

  it("brings back only translations that are published, without the source text", async () => {
    const { tms, work } = open({
      "GET /files-api/v2/projects/p1/locales/fr/file": () => new TextEncoder().encode("{}"),
    });
    const download = { jobIds: ["job1"], path: "locales/en/home.json", format: "json" } as const;

    expect(
      await work.downloadTranslation({ ...download, jobIds: ["job1"], languageId: "fr" }),
    ).toHaveLength(2);
    const [call] = tms.sent("GET /files-api/v2/projects/p1/locales/fr/file");
    expect(Object.fromEntries(call!.query)).toEqual({
      fileUri: "locales/en/home.json",
      retrievalType: "published",
      includeOriginalStrings: "false",
    });
    expect(
      await work.downloadTranslation({ ...download, jobIds: ["job1"], languageId: "de" }),
    ).toBeNull();
  });
});

describe("PhraseWork", () => {
  const JOBS = "/web/api2/v1/projects/p1/jobs";
  const JOBS_V2 = "/web/api2/v2/projects/p1/jobs";
  const job = (uid: string, extra: Record<string, unknown> = {}) => ({
    uid,
    status: "NEW",
    targetLang: "fr",
    filename: "home.json",
    workflowLevel: 1,
    importStatus: { status: "OK" },
    ...extra,
  });
  const open = (routes: Record<string, Reply>) => {
    const tms = fakeTms(routes);
    const client = new PhraseTmsApiClient({ token: "token", fetchFn: tms.fetchFn });
    return { tms, work: new PhraseWork(client, "p1") };
  };

  it("makes a job for each language of the file", async () => {
    const { tms, work } = open({
      [`POST ${JOBS}`]: () => ({ jobs: [job("a"), job("b", { targetLang: "de" })] }),
      [`GET ${JOBS}/a`]: () => job("a"),
      [`GET ${JOBS}/b`]: () => job("b"),
    });

    expect(await work.createJob(request)).toEqual({ jobIds: ["a", "b"] });
    const headers = new Headers(tms.sent(`POST ${JOBS}`)[0]!.init.headers);
    expect(headers.get("Content-Type")).toBe("application/octet-stream");
    expect(headers.get("Content-Disposition")).toContain("home.json");
    expect(JSON.parse(headers.get("Memsource")!)).toEqual({
      targetLangs: ["fr", "de"],
      due: "2026-05-01T17:00:00.000Z",
    });
  });

  it("fails when Phrase can't read the file", async () => {
    const { work } = open({
      [`POST ${JOBS}`]: () => ({ jobs: [job("a")] }),
      [`GET ${JOBS}/a`]: () => job("a", { importStatus: { status: "ERROR" } }),
    });

    await expect(work.createJob(request)).rejects.toMatchObject({ code: "phrase_import_failed" });
  });

  it("still waits for work that is delivered, which the project manager may reject", async () => {
    const { work } = open({
      [`GET ${JOBS}/a`]: () => job("a", { status: "DELIVERED" }),
      [`GET ${JOBS}/b`]: () => job("b", { status: "COMPLETED" }),
    });

    const jobs = await work.getJobs(["a", "b"]);
    expect(jobs.map((entry) => entry.state)).toEqual(["open", "done"]);
  });

  it("brings back the file of the last workflow step", async () => {
    const { work } = open({
      [`GET ${JOBS}/a`]: () => job("a"),
      [`GET ${JOBS}/b`]: () => job("b", { workflowLevel: 2 }),
      [`PUT ${JOBS_V2}/b/targetFile`]: () => ({ asyncRequest: { id: 7 } }),
      "GET /web/api2/v1/async/7": () => ({ asyncResponse: { errorCode: null } }),
      [`GET ${JOBS_V2}/b/downloadTargetFile/7`]: () => new TextEncoder().encode("final"),
    });

    const content = await work.downloadTranslation({
      jobIds: ["a", "b"],
      path: "locales/en/home.json",
      format: "json",
      languageId: "fr",
    });
    expect(new TextDecoder().decode(content!)).toBe("final");
  });
});

describe("LokaliseWork", () => {
  const PROJECT = "/api2/projects/p1";
  const routes: Record<string, Reply> = {
    [`GET ${PROJECT}`]: () => ({ project_id: "p1", name: "Shop", base_language_iso: "en" }),
    [`GET ${PROJECT}/languages`]: () => ({
      languages: ["en", "fr", "de"].map((lang_iso, index) => ({ lang_id: index + 1, lang_iso })),
    }),
    [`POST ${PROJECT}/files/upload`]: () => ({ process: { process_id: "up1", status: "queued" } }),
    [`GET ${PROJECT}/processes/up1`]: () => ({
      process: { process_id: "up1", status: "finished" },
    }),
    [`GET ${PROJECT}/keys`]: () => ({
      keys: [{ key_id: 11, key_name: { web: "title" }, platforms: ["web"], translations: [] }],
    }),
    [`POST ${PROJECT}/tasks`]: () => ({
      task: { task_id: 5, title: "Home page", status: "created", languages: [] },
    }),
  };
  const open = (extra: Record<string, Reply> = {}) => {
    const tms = fakeTms({ ...routes, ...extra });
    const client = new LokaliseApiClient({
      token: "token",
      baseUrl: "https://api.lokalise.com/api2",
      fetchFn: tms.fetchFn,
    });
    return { tms, work: new LokaliseWork(client, "p1") };
  };

  it("offers the project's languages without the one it translates from", async () => {
    expect(await open().work.listLanguages()).toEqual(["fr", "de"]);
  });

  it("uploads the file and opens a task for its strings", async () => {
    const { tms, work } = open();

    expect(await work.createJob({ ...request, assigneeIds: ["42"] })).toEqual({ jobIds: ["5"] });
    expect(tms.json(`POST ${PROJECT}/files/upload`)).toMatchObject({
      filename: "locales/en/home.json",
      lang_iso: "en",
      replace_modified: true,
    });
    expect(tms.sent(`GET ${PROJECT}/keys`)[0]!.query.get("filter_filenames")).toBe(
      "locales/en/home.json",
    );
    expect(tms.json(`POST ${PROJECT}/tasks`)).toEqual({
      title: "Home page",
      keys: [11],
      languages: [
        { language_iso: "fr", users: [42] },
        { language_iso: "de", users: [42] },
      ],
      due_date: "2026-05-01 17:00:00",
    });
  });

  it("opens no task when Lokalise can't read the file, and gives its reason", async () => {
    const { tms, work } = open({
      [`GET ${PROJECT}/processes/up1`]: () => ({
        process: { process_id: "up1", status: "failed", message: "Invalid JSON" },
      }),
    });

    await expect(work.createJob(request)).rejects.toMatchObject({
      code: "lokalise_upload_failed",
      message: expect.stringContaining("Invalid JSON"),
    });
    expect(tms.sent(`POST ${PROJECT}/tasks`)).toHaveLength(0);
  });

  it("refuses names where Lokalise takes user IDs, before it sends anything", async () => {
    const { tms, work } = open();

    await expect(work.createJob({ ...request, assigneeIds: ["someone"] })).rejects.toMatchObject({
      code: "invalid_lokalise_assignees",
    });
    expect(tms.sent(`POST ${PROJECT}/files/upload`)).toHaveLength(0);
  });

  it("takes the language's file out of the archive", async () => {
    const zip = new JSZip();
    zip.file("fr.json", '{"title":"Bienvenue"}');
    const archive = await zip.generateAsync({ type: "uint8array" });
    const { tms, work } = open({
      [`POST ${PROJECT}/files/download`]: () => ({
        project_id: "p1",
        bundle_url: "https://bundles.example.com/b.zip",
      }),
      "GET /b.zip": () => archive,
    });

    const content = await work.downloadTranslation({
      jobIds: ["5"],
      path: "locales/en/home.json",
      format: "json",
      languageId: "fr",
    });
    expect(new TextDecoder().decode(content!)).toBe('{"title":"Bienvenue"}');
    expect(tms.json(`POST ${PROJECT}/files/download`)).toMatchObject({
      filter_langs: ["fr"],
      filter_filenames: ["locales/en/home.json"],
      export_empty_as: "skip",
    });
  });
});
