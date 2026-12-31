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
import { randomUUID } from "node:crypto";

import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const { turnResponseMock } = vi.hoisted(() => ({
  turnResponseMock: vi.fn(
    () =>
      new Response("data: reply\n\n", {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      }),
  ),
}));

vi.mock("@/lib/billing/ai-features", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/ai-features")>()),
  ensureAiFeaturesAllowed: vi.fn(async () => ({ ok: true, value: undefined })),
}));

vi.mock("@/lib/providers/organization-language-model", () => ({
  resolveHyperlocaliseAgentLanguageModel: vi.fn(async () => ({
    model: "openai/gpt-6-luna",
    source: "gateway",
    modelId: "openai/gpt-6-luna",
  })),
}));

vi.mock("@/agents/automation-assistant/agent/channels/web", () => ({
  createAutomationAssistantTurnResponse: turnResponseMock,
}));

import { createApp } from "@/api/app";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { buildWorkspaceAutomationEditorContext } from "@/lib/agents/workspace-automation-editor-context";
import { createDefaultWorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { db } from "@/lib/database/client";
import { env } from "@/lib/env";
import {
  GO_SVC_SERVICE_TOKEN_HEADER,
  mintGoSvcServiceToken,
} from "@/lib/go-svc/go-svc-service-token";

import { IRIS_ORGANIZATION_HEADER, IRIS_USER_HEADER } from "./iris-automation-assistant.route";

const app = createApp();
const fixture = createProjectTestFixture();

type Person = { organizationId: string; userId: string };

function call(method: string, path: string, person: Partial<Person>, body?: unknown) {
  const headers = new Headers({
    "content-type": "application/json",
    [GO_SVC_SERVICE_TOKEN_HEADER]: mintGoSvcServiceToken(env.WORKOS_COOKIE_PASSWORD!),
  });
  if (person.organizationId) headers.set(IRIS_ORGANIZATION_HEADER, person.organizationId);
  if (person.userId) headers.set(IRIS_USER_HEADER, person.userId);
  return app.request(`/api/internal/iris/automation-assistant/sessions${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function setUp(): Promise<Person> {
  const { project, user } = await fixture.createStoredProjectFixture();
  return { organizationId: project.organizationId, userId: user.id };
}

async function start(person: Person) {
  const created = await call("POST", "", person, {});
  expect(created.status).toBe(201);
  return ((await created.json()) as { session: { id: string } }).session.id;
}

describe("internal iris automation assistant", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await fixture.cleanup();
  });

  it("keeps a session to the person go-svc names", async () => {
    const person = await setUp();
    const sessionId = await start(person);

    expect((await call("GET", `/${sessionId}`, person)).status).toBe(200);
    const colleague = { ...person, userId: randomUUID() };
    expect((await call("GET", `/${sessionId}`, colleague)).status).toBe(404);
    const elsewhere = { ...(await setUp()), userId: person.userId };
    expect((await call("GET", `/${sessionId}`, elsewhere)).status).toBe(404);

    expect((await call("DELETE", `/${sessionId}`, person)).status).toBe(204);
    expect((await call("GET", `/${sessionId}`, person)).status).toBe(404);
  });

  it("streams the reply to a message", async () => {
    const person = await setUp();
    const sessionId = await start(person);
    const response = await call("POST", `/${sessionId}/turns`, person, {
      messages: [{ role: "user", parts: [{ type: "text", text: "Post a weekly summary" }] }],
      pageContext: buildWorkspaceAutomationEditorContext({
        editorSessionId: "editor-1",
        mode: "create",
        automationId: null,
        form: createDefaultWorkspaceAutomationFormState(),
        connections: { slack: true },
        timeZone: "Australia/Sydney",
        repositories: [],
        crowdinProjectIds: [],
        contentfulConnectionIds: [],
      }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    expect(await response.text()).toBe("data: reply\n\n");
    expect(turnResponseMock).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: person.organizationId,
        text: "Post a weekly summary",
      }),
    );
  });

  it("refuses a call without go-svc's token or without a person", async () => {
    const person = await setUp();
    const unsigned = await app.request("/api/internal/iris/automation-assistant/sessions", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [IRIS_ORGANIZATION_HEADER]: person.organizationId,
        [IRIS_USER_HEADER]: person.userId,
      },
      body: "{}",
    });
    expect(unsigned.status).toBe(401);
    expect((await call("POST", "", { organizationId: person.organizationId }, {})).status).toBe(
      400,
    );
  });
});
