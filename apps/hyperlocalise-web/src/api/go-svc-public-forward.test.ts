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
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const envMock = vi.hoisted(() => ({
  NEXT_PUBLIC_API_BASE_URL: "https://go-svc.test" as string | undefined,
}));
vi.mock("@/lib/env", () => ({ env: envMock }));
const loggerMock = vi.hoisted(() => ({ error: vi.fn(), warn: vi.fn() }));
vi.mock("@/lib/log", () => ({ createLogger: () => loggerMock }));

import { forwardPublicRequestToGoSvc } from "./go-svc-public-forward";

const app = new Hono()
  .post("/api/v1/jobs/:jobId/claim", (c) =>
    forwardPublicRequestToGoSvc(c, `/v1/jobs/${encodeURIComponent(c.req.param("jobId"))}/claim`),
  )
  .get("/api/v1/projects/:projectId/files/download", (c) =>
    forwardPublicRequestToGoSvc(c, `/v1/projects/${c.req.param("projectId")}/files/download`),
  );

describe("forwardPublicRequestToGoSvc", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    envMock.NEXT_PUBLIC_API_BASE_URL = "https://go-svc.test";
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    fetchMock.mockReset();
    loggerMock.error.mockReset();
    loggerMock.warn.mockReset();
    vi.unstubAllGlobals();
  });

  it("sends the caller's credential and body to go-svc and answers with its response", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ job: { id: "job_1", claimed: true } }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "cache-control": "no-store",
          "x-other": "1",
        },
      }),
    );

    const response = await app.request("/api/v1/jobs/job_1/claim", {
      method: "POST",
      headers: {
        "x-api-key": "hl_key",
        cookie: "wos-session=secret",
        "content-type": "application/json",
      },
      body: "{}",
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ job: { id: "job_1", claimed: true } });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-other")).toBeNull();

    const [target, init] = fetchMock.mock.calls[0]!;
    expect((target as URL).href).toBe("https://go-svc.test/v1/jobs/job_1/claim");
    const headers = new Headers(init?.headers);
    expect(headers.get("x-api-key")).toBe("hl_key");
    expect(headers.get("cookie")).toBeNull();
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("manual");
  });

  it("keeps the query and passes error answers through", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: "file_variant_not_found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      }),
    );

    const response = await app.request(
      "/api/v1/projects/proj_1/files/download?sourcePath=a.png&locale=fr",
      { headers: { authorization: "Bearer agent" } },
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "file_variant_not_found" });
    const [target, init] = fetchMock.mock.calls[0]!;
    expect((target as URL).href).toBe(
      "https://go-svc.test/v1/projects/proj_1/files/download?sourcePath=a.png&locale=fr",
    );
    expect(init?.body).toBeUndefined();
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer agent");
    expect(loggerMock.warn).not.toHaveBeenCalled();
  });

  it("calls the production go-svc when no base URL is set", async () => {
    envMock.NEXT_PUBLIC_API_BASE_URL = undefined;
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));

    const response = await app.request("/api/v1/jobs/job_1/claim", { method: "POST" });

    expect(response.status).toBe(200);
    expect((fetchMock.mock.calls[0]![0] as URL).href).toBe(
      "https://api.hyperlocalise.com/v1/jobs/job_1/claim",
    );
  });

  it("answers 503 and logs the cause when go-svc does not answer", async () => {
    fetchMock.mockRejectedValue(
      new TypeError("fetch failed", {
        cause: Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }),
      }),
    );

    const response = await app.request(
      "/api/v1/projects/proj_1/files/download?sourcePath=a.png&locale=fr",
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: "public_api_unavailable" });
    expect(loggerMock.error).toHaveBeenCalledWith(
      expect.objectContaining({
        reason: "go_svc_unreachable",
        method: "GET",
        goSvcHost: "go-svc.test",
        goSvcPath: "/v1/projects/proj_1/files/download",
        error: "fetch failed",
        causeCode: "ECONNREFUSED",
        causeMessage: "connect ECONNREFUSED",
      }),
      expect.any(String),
    );
    expect(JSON.stringify(loggerMock.error.mock.calls)).not.toContain("a.png");
  });

  it("logs a go-svc server error without the query", async () => {
    fetchMock.mockResolvedValue(new Response("Bad Gateway", { status: 502 }));

    const response = await app.request(
      "/api/v1/projects/proj_1/files/download?sourcePath=secret.md&locale=fr",
    );

    expect(response.status).toBe(502);
    expect(loggerMock.warn).toHaveBeenCalledWith(
      expect.objectContaining({ reason: "go_svc_server_error", status: 502 }),
      expect.any(String),
    );
    expect(JSON.stringify(loggerMock.warn.mock.calls)).not.toContain("secret.md");
  });
});
