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
import { hashKey, QueryClient } from "@tanstack/react-query";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import type { Owner } from "./replica";
import { isUnconfirmed, keepAnswers, SavedAnswers } from "./saved-answers";
import { clearSavedRows } from "./saved-rows";

const alice: Owner = { userId: "alice", organizationId: "org" };
const bob: Owner = { userId: "bob", organizationId: "org" };
const PROJECTS = ["translation-projects", "acme", "native"];

describe("saved answers", () => {
  const stops: (() => void)[] = [];
  /** A page of its own, as after a reload. */
  const openPage = (owner = alice, uiLocale = "en") => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    stops.push(
      keepAnswers({
        queryClient,
        answers: new SavedAnswers(owner),
        organizationSlug: "acme",
        uiLocale,
      }),
    );
    return queryClient;
  };
  /** Reads a list that REST never answers, so that only a saved answer can show. */
  const waitForRest = (page: QueryClient, queryKey: readonly unknown[]) =>
    void page.fetchQuery({ queryKey, queryFn: () => new Promise<never>(() => {}) }).catch(() => {});
  const shown = (page: QueryClient, queryKey: readonly unknown[] = PROJECTS) =>
    page.getQueryData(queryKey);
  const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
  const visit = async (queryKey: readonly unknown[] = PROJECTS, data: unknown = ["Website"]) => {
    await openPage().fetchQuery({ queryKey, queryFn: () => data });
    await settle();
  };
  const refused = (status: number) =>
    new Error("No", { cause: new GoSvcClientError({ code: "no", message: "No", status }) });

  beforeEach(() => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    vi.stubGlobal("IDBKeyRange", IDBKeyRange);
  });
  afterEach(() => {
    for (const stop of stops.splice(0)) stop();
    vi.unstubAllGlobals();
  });

  it("shows the last answer on the next visit, as old as it is, until REST answers", async () => {
    await visit();
    const page = openPage();
    let answer: (value: string[]) => void = () => {};
    const read = page.fetchQuery({
      queryKey: PROJECTS,
      queryFn: () => new Promise<string[]>((resolve) => (answer = resolve)),
    });
    await vi.waitFor(() => expect(shown(page)).toEqual(["Website"]));
    const state = page.getQueryState(PROJECTS);
    expect(state).toMatchObject({ status: "success", fetchStatus: "fetching" });
    expect(state?.dataUpdatedAt).toBeLessThan(Date.now());
    expect(isUnconfirmed(page.getQueryCache(), hashKey(PROJECTS))).toBe(true);
    answer(["Website", "App"]);
    await read;
    expect(isUnconfirmed(page.getQueryCache(), hashKey(PROJECTS))).toBe(false);
    expect(shown(page)).toEqual(["Website", "App"]);
  });

  it.each([
    [["native-glossaries", "acme", "", null, null, "name"]],
    [["translation-memories", "acme", "library", { search: "" }]],
    [["reports", "acme", "words", { from: "2026-12-01" }]],
  ])("keeps %j", async (queryKey) => {
    await visit(queryKey);
    const page = openPage();
    waitForRest(page, queryKey);
    await vi.waitFor(() => expect(shown(page, queryKey)).toEqual(["Website"]));
  });

  it("shows a list that was asked for before it started", async () => {
    await visit();
    const queryClient = new QueryClient();
    waitForRest(queryClient, PROJECTS);
    stops.push(
      keepAnswers({
        queryClient,
        answers: new SavedAnswers(alice),
        organizationSlug: "acme",
        uiLocale: "en",
      }),
    );
    await vi.waitFor(() => expect(shown(queryClient)).toEqual(["Website"]));
  });

  it("does not replace what REST answered first", async () => {
    let load: (value: { data: unknown; savedAt: number }) => void = () => {};
    const queryClient = new QueryClient();
    const answers = {
      load: () => new Promise<{ data: unknown; savedAt: number }>((resolve) => (load = resolve)),
      save: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
    };
    stops.push(keepAnswers({ queryClient, answers, organizationSlug: "acme", uiLocale: "en" }));
    await queryClient.fetchQuery({ queryKey: PROJECTS, queryFn: () => ["New"] });
    load({ data: ["Old"], savedAt: 1 });
    await settle();
    expect(shown(queryClient)).toEqual(["New"]);
  });

  it.each([
    ["another person", bob, "en"],
    ["a page in another language", alice, "vi"],
  ])("shows nothing to %s", async (_, owner, uiLocale) => {
    await visit();
    const page = openPage(owner, uiLocale);
    waitForRest(page, PROJECTS);
    await settle();
    expect(shown(page)).toBeUndefined();
  });

  it.each([
    ["other queries", ["job-events", "acme", "job"]],
    ["other workspaces", ["translation-projects", "zoo", "native"]],
    ["another system's projects", ["translation-projects", "acme", "tms-live"]],
    ["another system's files", ["project-files", "acme", "ext:crowdin:7"]],
    ["another system's glossary", ["glossary", "acme", "crowdin:glossary:42"]],
    ["another system's memories", ["translation-memories", "acme", "live", "7", "crowdin"]],
    ["what a report's form starts from", ["reports", "acme", "rate-cards"]],
  ])("does not keep %s", async (_, queryKey) => {
    await visit(queryKey);
    const page = openPage();
    waitForRest(page, queryKey);
    await settle();
    expect(shown(page, queryKey)).toBeUndefined();
  });

  it("does not keep what the page only expects to be true", async () => {
    openPage().setQueryData(PROJECTS, ["Unsaved"]);
    await settle();
    const page = openPage();
    waitForRest(page, PROJECTS);
    await settle();
    expect(shown(page)).toBeUndefined();
  });

  it.each([403, 404])("forgets a list that REST refuses with %i", async (status) => {
    await visit();
    const page = openPage();
    let refuse: (value: Error) => void = () => {};
    const read = page.fetchQuery({
      queryKey: PROJECTS,
      queryFn: () => new Promise<never>((_, reject) => (refuse = reject)),
    });
    const failed = expect(read).rejects.toThrow("No");
    await vi.waitFor(() => expect(shown(page)).toEqual(["Website"]));
    refuse(refused(status));
    await failed;
    expect(shown(page)).toBeUndefined();
    expect(page.getQueryState(PROJECTS)?.status).toBe("error");
    await settle();
    const next = openPage();
    waitForRest(next, PROJECTS);
    await settle();
    expect(shown(next)).toBeUndefined();
  });

  it("goes on showing a list when REST cannot be reached", async () => {
    await visit();
    const page = openPage();
    let fail: (value: Error) => void = () => {};
    const read = page.fetchQuery({
      queryKey: PROJECTS,
      queryFn: () => new Promise<never>((_, reject) => (fail = reject)),
    });
    const failed = expect(read).rejects.toThrow();
    await vi.waitFor(() => expect(shown(page)).toEqual(["Website"]));
    fail(refused(503));
    await failed;
    expect(shown(page)).toEqual(["Website"]);
  });

  it("is dropped with the other saved rows", async () => {
    await visit();
    await clearSavedRows(alice);
    const own = openPage();
    waitForRest(own, PROJECTS);
    await vi.waitFor(() => expect(shown(own)).toEqual(["Website"]));
    await clearSavedRows();
    const page = openPage();
    waitForRest(page, PROJECTS);
    await settle();
    expect(shown(page)).toBeUndefined();
  });
});
