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
import type { DrainContext, WideEvent } from "evlog";
import { DrizzleQueryError } from "drizzle-orm";
import { evlog, type EvlogVariables } from "evlog/hono";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { configureLoggerForTest, createLogger } from "@/lib/log";

import { validationErrorResponse } from "./errors";
import { requestLog } from "./request-log";

const events: WideEvent[] = [];

beforeEach(() => {
  events.length = 0;
  configureLoggerForTest({
    silent: true,
    drain: (context: DrainContext) => {
      events.push(context.event);
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  configureLoggerForTest({});
});

function testApp() {
  const projects = new Hono()
    .use("*", async (c, next) => {
      if (c.req.header("x-refuse")) return c.json({ error: "unauthorized" }, 401);
      await next();
    })
    .get("/:projectId", (c) => c.json({ project: {} }))
    .get("/:projectId/file", (c) =>
      c.json({ error: "file_not_found", message: "Anna's file.docx was not found" }, 404),
    )
    .post("/:projectId", (c) =>
      validationErrorResponse(c, "invalid_payload", "Request validation failed", [
        { code: "custom", path: ["metadata", "Anna"], message: "Anna is wrong", input: "Anna" },
      ]),
    )
    .get("/:projectId/provider", (c) => c.json({ error: "provider_unavailable" }, 502))
    .get("/:projectId/crash", () => {
      throw new Error("crashed");
    })
    .get("/:projectId/failed-query", () => {
      throw new DrizzleQueryError("select 1 where name = $1", ["Anna"], new Error("timed out"));
    })
    .get("/:projectId/go-svc", async (c) => {
      createLogger("route").info("calling go-svc");
      await createGoSvcServerClient()
        .guidelines.sweep()
        .catch(() => undefined);
      return c.json({});
    });
  return new Hono<EvlogVariables>()
    .use("*", evlog())
    .use("*", requestLog())
    .onError((_error, c) => c.json({ error: "internal_error" }, 500))
    .notFound((c) => c.json({ error: "not_found" }, 404))
    .route("/orgs/:organizationSlug/projects", projects);
}

async function requestLine(path: string, init?: RequestInit) {
  const response = await testApp().request(path, init);
  return { response, line: events.find((event) => "path" in event)! };
}

describe("request log", () => {
  it("names the route template and keeps a success at info", async () => {
    const { line } = await requestLine("/orgs/acme/projects/1");

    expect(line).toMatchObject({
      level: "info",
      status: 200,
      route: "/orgs/:organizationSlug/projects/:projectId",
    });
    expect(line.code).toBeUndefined();
  });

  it("names the record it was for and not the workspace", async () => {
    const projectId = "project_3f1b7c2a-0000-4000-8000-000000000000";
    const { line } = await requestLine(`/orgs/acme/projects/${projectId}?file=Anna.docx`);

    expect(line).toMatchObject({
      path: "/orgs/:organizationSlug/projects/:projectId",
      projectId,
    });
    expect(JSON.stringify(events)).not.toContain("acme");
    expect(JSON.stringify(events)).not.toContain("Anna");
  });

  it("logs a thrown error without the values of its query", async () => {
    const { line } = await requestLine("/orgs/acme/projects/1/failed-query");

    expect(line.level).toBe("error");
    expect(JSON.stringify(line)).toContain("select 1 where name = $1");
    expect(JSON.stringify(line)).toContain("timed out");
    expect(JSON.stringify(events)).not.toContain("Anna");
  });

  it("logs a refusal as a warning with its code, not its message", async () => {
    const { line, response } = await requestLine("/orgs/acme/projects/1/file");

    expect(line).toMatchObject({
      level: "warn",
      code: "file_not_found",
      route: "/orgs/:organizationSlug/projects/:projectId/file",
    });
    expect(JSON.stringify(line)).not.toContain("Anna");
    // Reading the code leaves the answer as it was.
    await expect(response.json()).resolves.toMatchObject({ error: "file_not_found" });
  });

  it("names the invalid fields without what the caller sent", async () => {
    const { line } = await requestLine("/orgs/acme/projects/1", { method: "POST" });

    expect(line).toMatchObject({ code: "invalid_payload", invalidFields: ["metadata"] });
    expect(JSON.stringify(line)).not.toContain("Anna");
  });

  it("logs a failure a route answers itself, and one it throws, as errors", async () => {
    const answered = await requestLine("/orgs/acme/projects/1/provider");
    expect(answered.line).toMatchObject({ level: "error", code: "provider_unavailable" });

    events.length = 0;
    const thrown = await requestLine("/orgs/acme/projects/1/crash");
    expect(thrown.line).toMatchObject({ level: "error", code: "internal_error", status: 500 });
  });

  it("names the route a refused sign-in was for", async () => {
    const { line } = await requestLine("/orgs/acme/projects/1", { headers: { "x-refuse": "1" } });

    expect(line).toMatchObject({
      code: "unauthorized",
      route: "/orgs/:organizationSlug/projects/:projectId",
    });
  });

  it("says when no route matched", async () => {
    const { line } = await requestLine("/nowhere");

    expect(line).toMatchObject({ route: "unmatched", code: "not_found" });
  });

  it("uses Vercel's request ID on every line and on calls to go-svc", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({}),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { line } = await requestLine("/orgs/acme/projects/1/go-svc", {
      headers: { "x-vercel-id": "syd1::abc", "x-request-id": "chosen-by-caller" },
    });

    expect(line.requestId).toBe("syd1::abc");
    expect(events.find((event) => event.message === "calling go-svc")?.requestId).toBe("syd1::abc");
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("x-request-id")).toBe("syd1::abc");
  });
});
