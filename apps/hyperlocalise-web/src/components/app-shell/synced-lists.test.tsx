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
// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { SyncedLists } from "./synced-lists";

const page = vi.hoisted(() => ({
  pathname: "/org/acme/projects",
  reads: null as { owner: { userId: string; organizationId: string } } | null,
  follows: [] as {
    list: string;
    projectId?: string;
    enabled?: boolean;
    onChange: (liveSince?: number) => Promise<unknown>;
  }[],
}));
vi.mock("next/navigation", () => ({ usePathname: () => page.pathname }));
vi.mock("@/lib/harmonia/harmonia-provider", () => ({ useHarmoniaReads: () => page.reads }));
const keep = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }));
vi.mock("@/lib/harmonia/saved-answers", async (load) => ({
  ...(await load<typeof import("@/lib/harmonia/saved-answers")>()),
  keepAnswers: keep.start.mockReturnValue(keep.stop),
}));
vi.mock("@/lib/harmonia/use-list-changes", () => ({
  useListChanges: (follow: (typeof page.follows)[number]) => void page.follows.push(follow),
}));

const KEYS = [
  ["translation-projects", "acme", "native"],
  ["translation-projects", "acme", "tms-live"],
  ["translation-project", "acme", "a"],
  ["translation-project", "acme", "ext:crowdin:7"],
  ["project-files", "acme", "a", 501],
  ["project-files", "acme", "b", 501],
  ["project-file-progress", "acme", "a", "fr", null],
];
const TASK_KEYS = [
  ["jobs", "acme", "native", {}],
  ["job", "acme", "a", "job-1"],
  ["project-overview-jobs", "acme", "a"],
];
const PROVIDER_TASKS = ["jobs", "acme", "tms-live", {}];
const GUIDELINE_KEYS = [
  ["guideline-documents", "acme", null],
  ["guideline-documents", "acme", "ext:crowdin:7"],
  ["guideline-document-assignments", "acme"],
  ["content-editor-guidance", "acme", "a"],
];

function open(pathname: string, { isVendor = false, keys = KEYS as unknown[][] } = {}) {
  page.pathname = pathname;
  page.follows = [];
  const queryClient = new QueryClient();
  for (const key of keys) queryClient.setQueryData(key, []);
  const { unmount } = render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en">
        <SyncedLists organizationSlug="acme" isVendor={isVendor} />
      </IntlProvider>
    </QueryClientProvider>,
  );
  const [projects, files, progress, tasks, guidelines] = page.follows;
  const readAgain = () => keys.filter((key) => queryClient.getQueryState(key)?.isInvalidated);
  return { projects, files, progress, tasks, guidelines, readAgain, queryClient, unmount };
}

describe("SyncedLists", () => {
  beforeEach(() => {
    page.reads = null;
    keep.start.mockClear();
    keep.stop.mockClear();
  });

  it("keeps answers only in a workspace with Harmonia, while the app is open", () => {
    open("/org/acme/projects");
    expect(keep.start).not.toHaveBeenCalled();
    page.reads = { owner: { userId: "alice", organizationId: "org" } };
    const { queryClient, unmount } = open("/org/acme/projects");
    expect(keep.start).toHaveBeenCalledTimes(1);
    expect(keep.start).toHaveBeenCalledWith(
      expect.objectContaining({ queryClient, organizationSlug: "acme", uiLocale: "en" }),
    );
    unmount();
    expect(keep.stop).toHaveBeenCalledTimes(1);
  });

  it("reads once more after a read that was under way", async () => {
    const { projects, queryClient } = open("/org/acme/projects");
    const answers: ((names: string[]) => void)[] = [];
    const queryFn = vi.fn(() => new Promise<string[]>((resolve) => answers.push(resolve)));
    const observer = new QueryObserver<string[]>(queryClient, { queryKey: KEYS[0], queryFn });
    const stop = observer.subscribe(() => {});
    expect(queryFn).toHaveBeenCalledTimes(1);
    const done = projects.onChange();
    expect(queryFn).toHaveBeenCalledTimes(1);
    answers[0](["Before the change"]);
    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
    answers[1](["After the change"]);
    await done;
    expect(queryClient.getQueryData(KEYS[0])).toEqual(["After the change"]);
    expect(queryFn).toHaveBeenCalledTimes(2);
    stop();
  });

  it("does not repeat a read that began after the list went live", async () => {
    const { projects, readAgain, queryClient } = open("/org/acme/projects");
    const liveSince = Date.now();
    queryClient.setQueryData(KEYS[0], [], { updatedAt: liveSince + 1 });
    queryClient.setQueryData(KEYS[2], [], { updatedAt: liveSince - 1 });
    await projects.onChange(liveSince);
    expect(readAgain()).toEqual([KEYS[2]]);
    await projects.onChange();
    expect(readAgain()).toEqual([KEYS[0], KEYS[2]]);
  });

  it.each([
    [503, false],
    [403, true],
    [404, true],
  ])("a read that fails with %i counts as read: %s", async (status, isRead) => {
    const { projects, queryClient } = open("/org/acme/projects");
    const error = new Error("No", {
      cause: new GoSvcClientError({ code: "no", message: "No", status }),
    });
    const queryFn = () => Promise.reject<string[]>(error);
    const stop = new QueryObserver<string[]>(queryClient, {
      queryKey: KEYS[0],
      queryFn,
      retry: false,
      staleTime: Infinity,
    }).subscribe(() => {});
    if (isRead) await projects.onChange();
    else await expect(projects.onChange()).rejects.toBe(error);
    stop();
  });

  it("reads the project lists again, without another system's", async () => {
    const { projects, files, readAgain } = open("/org/acme/projects");
    expect(files.enabled).toBe(false);
    await projects.onChange();
    expect(readAgain()).toEqual([KEYS[0], KEYS[2]]);
  });

  it("reads again what it shows of the open project's files", async () => {
    const { files, readAgain } = open("/org/acme/projects/a/files");
    expect(files).toMatchObject({ list: "files", projectId: "a", enabled: true });
    await files.onChange();
    expect(readAgain()).toEqual([KEYS[4]]);
  });

  it("reads the open project's progress again, and not its files", async () => {
    const { progress, readAgain } = open("/org/acme/projects/a/files");
    expect(progress).toMatchObject({ list: "progress", projectId: "a", enabled: true });
    await progress.onChange();
    expect(readAgain()).toEqual([KEYS[6]]);
  });

  it("reads tasks again, without another system's", async () => {
    const { tasks, readAgain } = open("/org/acme/jobs", { keys: [...TASK_KEYS, PROVIDER_TASKS] });
    expect(tasks.list).toBe("tasks");
    await tasks.onChange();
    expect(readAgain()).toEqual(TASK_KEYS);
  });

  it("reads guidelines again, also those of another system's project", async () => {
    const { guidelines, readAgain } = open("/org/acme/knowledge", { keys: GUIDELINE_KEYS });
    expect(guidelines).toMatchObject({ list: "guidelines", enabled: true });
    await guidelines.onChange();
    expect(readAgain()).toEqual(GUIDELINE_KEYS);
  });

  it("follows only their own tasks for a vendor", () => {
    open("/org/acme/projects/a/files", { isVendor: true });
    const followed = page.follows.filter(({ enabled }) => enabled !== false);
    expect(followed.map(({ list }) => list)).toEqual(["person-tasks"]);
  });

  it("does not follow a project of another system", () => {
    const { files, progress } = open("/org/acme/projects/ext%3Acrowdin%3A7/files");
    expect([files.enabled, progress.enabled]).toEqual([false, false]);
  });
});
