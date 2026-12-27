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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcProjectBranchApi } from "./go-svc-project-branch-api";
import { DEFAULT_GO_SVC_BASE_URL, GoSvcRequest } from "./go-svc-request";

const branch = { id: "branch-1", name: "release" };

function answer(status: number, body: unknown, retryAfter?: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: retryAfter ? { "Retry-After": retryAfter } : {},
  });
}

/** An answer whose connection drops after the status arrived. */
function cutOff(status: number) {
  const body = new ReadableStream({ pull: (stream) => stream.error(new TypeError("cut off")) });
  return new Response(body, { status });
}

function operation(status: string, rest: object = {}) {
  return { operation: { id: "op-1", type: "branch.create", status, result: null, ...rest } };
}

function branchApi(fetchMock: ReturnType<typeof vi.fn>) {
  return new GoSvcProjectBranchApi(
    new GoSvcRequest({
      getAccessToken: () => "token",
      fetch: fetchMock as unknown as typeof fetch,
    }),
  );
}

function create(fetchMock: ReturnType<typeof vi.fn>, signal?: AbortSignal) {
  return branchApi(fetchMock).createAndWait("acme", "project-1", { name: "release" }, { signal });
}

describe("runOperation", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("starts an operation and reads it until it has ended", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(answer(202, operation("queued"), "1"))
      .mockResolvedValueOnce(answer(200, operation("running"), "3"))
      .mockResolvedValueOnce(answer(200, operation("succeeded", { result: { branch } })));
    const created = create(fetchMock);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2_900);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(100);
    await expect(created).resolves.toEqual({ branch });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project-1/branches`);
    const headers = new Headers(init.headers);
    expect(headers.get("Prefer")).toBe("respond-async");
    expect(headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/operations/op-1`,
    );
  });

  it("syncs a branch as an operation", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(answer(202, operation("queued"), "1"))
      .mockResolvedValueOnce(answer(200, operation("succeeded", { result: { branch } })));
    const synced = branchApi(fetchMock).syncAndWait("acme", "project-1", "feature/cart", {
      strategy: "use_base",
    });
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(synced).resolves.toEqual({ branch });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project-1/branches/feature%2Fcart/sync`,
    );
    expect(init.body).toBe(JSON.stringify({ strategy: "use_base" }));
    expect(new Headers(init.headers).get("Prefer")).toBe("respond-async");
  });

  it("sends the caller's idempotency key", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(answer(201, { branch }));
    await branchApi(fetchMock).createAndWait(
      "acme",
      "project-1",
      { name: "release" },
      { idempotencyKey: "mcp:1" },
    );
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get("Idempotency-Key")).toBe("mcp:1");
  });

  it("takes the answer of a server that did the work in the request", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(answer(201, { branch }));
    await expect(create(fetchMock)).resolves.toEqual({ branch });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("asks again with the same key when the first answer is lost", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(answer(202, operation("succeeded", { result: { branch } })));
    await expect(create(fetchMock)).resolves.toEqual({ branch });
    const keys = fetchMock.mock.calls.map(([, init]) =>
      new Headers((init as RequestInit).headers).get("Idempotency-Key"),
    );
    expect(keys[0]).toBe(keys[1]);
  });

  it.each([202, 201])("asks again when the body of a %i answer is lost", async (status) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(cutOff(status))
      .mockResolvedValueOnce(answer(202, operation("succeeded", { result: { branch } })));
    await expect(create(fetchMock)).resolves.toEqual({ branch });
    const keys = fetchMock.mock.calls.map(([, init]) =>
      new Headers((init as RequestInit).headers).get("Idempotency-Key"),
    );
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("keeps reading through a short outage", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(answer(202, operation("queued"), "1"))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(answer(503, { error: "unavailable" }))
      .mockResolvedValueOnce(cutOff(200))
      .mockResolvedValueOnce(answer(200, operation("succeeded", { result: { branch } })));
    const created = create(fetchMock);
    await vi.advanceTimersByTimeAsync(16_000);
    await expect(created).resolves.toEqual({ branch });
  });

  it.each([
    [answer(409, { error: "branch_name_taken", message: "Taken." }), "branch_name_taken"],
    [
      answer(
        202,
        operation("failed", { error: { code: "branch_busy", message: "Busy.", retryable: true } }),
      ),
      "branch_busy",
    ],
    [answer(202, operation("cancelled")), "operation_cancelled"],
  ])("reports why it failed", async (response, code) => {
    await expect(create(vi.fn().mockResolvedValueOnce(response))).rejects.toMatchObject({ code });
  });

  it("does not call the action failed when its status can no longer be read", async () => {
    const forbidden = vi
      .fn()
      .mockResolvedValueOnce(answer(202, operation("running"), "1"))
      .mockResolvedValueOnce(answer(403, { error: "forbidden", message: "No access." }));
    const refused = expect(create(forbidden)).rejects.toMatchObject({
      code: "operation_status_unknown",
      cause: { code: "forbidden" },
    });
    await vi.advanceTimersByTimeAsync(1_000);
    await refused;

    const offline = vi
      .fn()
      .mockResolvedValueOnce(answer(202, operation("running"), "1"))
      .mockRejectedValue(new TypeError("Failed to fetch"));
    const lost = expect(create(offline)).rejects.toMatchObject({
      code: "operation_status_unknown",
      cause: { code: "network_error" },
    });
    await vi.advanceTimersByTimeAsync(60_000);
    await lost;
  });

  it("stops waiting when aborted", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn().mockResolvedValueOnce(answer(202, operation("queued"), "9"));
    const created = create(fetchMock, controller.signal);
    const rejected = expect(created).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(1_000);
    controller.abort();
    await rejected;
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("does not abort the request that starts the work", async () => {
    const controller = new AbortController();
    let respond!: (response: Response) => void;
    const fetchMock = vi.fn().mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        respond = resolve;
      }),
    );
    const created = create(fetchMock, controller.signal);
    const rejected = expect(created).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    expect((fetchMock.mock.calls[0]![1] as RequestInit).signal).toBeUndefined();

    // The waiting ends at once, not when go-svc answers.
    await rejected;
    respond(answer(202, operation("queued"), "1"));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
