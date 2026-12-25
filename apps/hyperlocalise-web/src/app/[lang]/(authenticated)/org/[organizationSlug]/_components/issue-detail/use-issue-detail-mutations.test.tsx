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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { DEFAULT_GO_SVC_BASE_URL, GoSvcClient } from "@/lib/go-svc/go-svc-client";

import type { IssueDetailIssue } from "@/packages/queries/answering-queries/issue-detail";
import { issueDetailQueryKey } from "./use-issue-detail-query";
import { issueFeedQueryKey } from "./use-issue-feed";
import { useIssueDetailMutations } from "./use-issue-detail-mutations";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: new GoSvcClient({
      getAccessToken: () => "access-token",
    }),
    loading: false,
  }),
}));

const organizationSlug = "acme";
const projectId = "00000000-0000-4000-8000-000000000010";

const issue: IssueDetailIssue = {
  id: "00000000-0000-4000-8000-000000000001",
  identifier: "TEST-1",
  title: "Original title",
  description: "Original description",
  issueType: "general_question",
  status: "open",
  targetLocale: null,
  sourcePath: null,
  segmentId: null,
  translationKeyId: null,
  linkedCommentId: null,
  linkedAgentRunId: null,
  linkKind: null,
  linkLabel: null,
  linkUrl: null,
  templateKey: null,
  assigneeUserId: null,
  reporter: null,
  assignee: null,
  key: null,
  sourceText: null,
  createdAt: "2026-07-21T00:00:00.000Z",
  updatedAt: "2026-07-21T00:00:00.000Z",
  resolvedAt: null,
  values: {},
  isWatching: false,
};

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((nextResolve) => {
    resolve = nextResolve;
  });
  return { promise, resolve };
}

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <IntlProvider locale="en" messages={{}}>
          {children}
        </IntlProvider>
      </QueryClientProvider>
    );
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("useIssueDetailMutations", () => {
  it("does not abort an in-flight issue update when another field update starts", async () => {
    const titleSave = createDeferred<Response>();
    const statusSave = createDeferred<Response>();
    const titleSignalRef: { current: AbortSignal | undefined } = { current: undefined };
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const rawBody = init?.body;
      const body = JSON.parse(
        typeof rawBody === "string" ? rawBody : JSON.stringify(rawBody ?? {}),
      ) as Record<string, unknown>;
      if ("title" in body) {
        titleSignalRef.current = init?.signal ?? undefined;
        return titleSave.promise;
      }
      if ("status" in body) {
        return statusSave.promise;
      }
      throw new Error(`unexpected request body: ${JSON.stringify(body)}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const queryClient = new QueryClient({
      defaultOptions: {
        mutations: { retry: false },
        queries: { retry: false },
      },
    });

    const { result } = renderHook(
      () =>
        useIssueDetailMutations({
          organizationSlug,
          projectId,
          issueId: issue.identifier,
        }),
      { wrapper: createWrapper(queryClient) },
    );

    act(() => {
      result.current.updateIssue.mutate({ title: "Updated title" });
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    act(() => {
      result.current.updateIssue.mutate({ status: "in_progress" });
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    expect(titleSignalRef.current?.aborted).toBe(false);

    titleSave.resolve(
      new Response(JSON.stringify({ issue: { ...issue, title: "Updated title" } }), {
        status: 200,
      }),
    );
    statusSave.resolve(
      new Response(JSON.stringify({ issue: { ...issue, status: "in_progress" } }), {
        status: 200,
      }),
    );

    await waitFor(() => {
      expect(result.current.updateIssue.isSuccess).toBe(true);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(titleSignalRef.current?.aborted).toBe(false);
  });

  it("keeps earlier field updates when a later concurrent response arrives out of order", async () => {
    const titleSave = createDeferred<Response>();
    const statusSave = createDeferred<Response>();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const rawBody = init?.body;
      const body = JSON.parse(
        typeof rawBody === "string" ? rawBody : JSON.stringify(rawBody ?? {}),
      ) as Record<string, unknown>;
      if ("title" in body) {
        return titleSave.promise;
      }
      if ("status" in body) {
        return statusSave.promise;
      }
      throw new Error(`unexpected request body: ${JSON.stringify(body)}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const queryClient = new QueryClient({
      defaultOptions: {
        mutations: { retry: false },
        queries: { retry: false },
      },
    });
    const queryKey = issueDetailQueryKey(organizationSlug, projectId, issue.identifier);
    queryClient.setQueryData(queryKey, issue);

    const { result } = renderHook(
      () =>
        useIssueDetailMutations({
          organizationSlug,
          projectId,
          issueId: issue.identifier,
        }),
      { wrapper: createWrapper(queryClient) },
    );

    act(() => {
      result.current.updateIssue.mutate({ title: "Updated title" });
      result.current.updateIssue.mutate({ status: "in_progress" });
    });

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    // Title response first (fresh title, stale status).
    await act(async () => {
      titleSave.resolve(
        new Response(JSON.stringify({ issue: { ...issue, title: "Updated title" } }), {
          status: 200,
        }),
      );
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(queryClient.getQueryData<IssueDetailIssue>(queryKey)?.title).toBe("Updated title");
    });

    // Status response second with a stale full snapshot that still has the old title.
    await act(async () => {
      statusSave.resolve(
        new Response(
          JSON.stringify({
            issue: { ...issue, status: "in_progress", title: "Original title" },
          }),
          { status: 200 },
        ),
      );
      await Promise.resolve();
    });

    await waitFor(() => {
      const cached = queryClient.getQueryData<IssueDetailIssue>(queryKey);
      expect(cached?.status).toBe("in_progress");
      expect(cached?.title).toBe("Updated title");
    });
  });

  it("aborts in-flight updates when cancelPending is called", async () => {
    const titleSave = createDeferred<Response>();
    const titleSignalRef: { current: AbortSignal | undefined } = { current: undefined };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        titleSignalRef.current = init?.signal ?? undefined;
        return titleSave.promise;
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: {
        mutations: { retry: false },
        queries: { retry: false },
      },
    });

    const { result } = renderHook(
      () =>
        useIssueDetailMutations({
          organizationSlug,
          projectId,
          issueId: issue.identifier,
        }),
      { wrapper: createWrapper(queryClient) },
    );

    act(() => {
      result.current.updateIssue.mutate({ title: "Updated title" });
    });

    await waitFor(() => {
      expect(titleSignalRef.current).toBeDefined();
    });

    act(() => {
      result.current.cancelPending();
    });

    expect(titleSignalRef.current?.aborted).toBe(true);
  });

  it("reloads the activity after a type or priority change, and not after a title change", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        Response.json(url.endsWith("/values") ? { value: { value: "P1" } } : { issue }),
      ),
    );
    const queryClient = new QueryClient();
    queryClient.setQueryData(
      issueDetailQueryKey(organizationSlug, projectId, issue.identifier),
      issue,
    );
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(
      () => useIssueDetailMutations({ organizationSlug, projectId, issueId: issue.identifier }),
      { wrapper: createWrapper(queryClient) },
    );
    const feedReloads = () =>
      invalidate.mock.calls.filter(
        ([filters]) =>
          JSON.stringify(filters?.queryKey) ===
          JSON.stringify(issueFeedQueryKey(organizationSlug, projectId, issue.id)),
      ).length;

    await act(() => result.current.updateIssue.mutateAsync({ title: "New title" }));
    expect(feedReloads()).toBe(0);
    await act(() => result.current.updateIssue.mutateAsync({ issueType: "qa_failure" }));
    expect(feedReloads()).toBe(1);
    await act(() => result.current.setValue.mutateAsync({ columnKey: "owner_note", value: "x" }));
    expect(feedReloads()).toBe(1);
    await act(() => result.current.setValue.mutateAsync({ columnKey: "priority", value: "P1" }));
    expect(feedReloads()).toBe(2);
  });

  it("deletes the issue and notifies the caller", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const onDeleted = vi.fn();

    const queryClient = new QueryClient({
      defaultOptions: {
        mutations: { retry: false },
        queries: { retry: false },
      },
    });
    const queryKey = issueDetailQueryKey(organizationSlug, projectId, issue.identifier);
    queryClient.setQueryData(queryKey, issue);

    const { result } = renderHook(
      () =>
        useIssueDetailMutations({
          organizationSlug,
          projectId,
          issueId: issue.identifier,
          onDeleted,
        }),
      { wrapper: createWrapper(queryClient) },
    );

    await act(async () => {
      await result.current.deleteIssue.mutateAsync();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/${organizationSlug}/projects/${projectId}/issue-sheet/${issue.identifier}`,
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(queryClient.getQueryData(queryKey)).toBeUndefined();
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });
});
