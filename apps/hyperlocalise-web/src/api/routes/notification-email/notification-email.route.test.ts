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
import { testClient } from "hono/testing";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { resolveApiAuthContextFromSessionMock, sendMock } = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
  sendMock: vi.fn(),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return { ...actual, resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock };
});

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMock };
  },
}));

import { app } from "@/api/app";
import type { WorkosAuthIdentity } from "@/api/auth/workos";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import type { AppType } from "@/api/typed-app";
import { db } from "@/lib/database/client";
import { env } from "@/lib/env";

const client = testClient<AppType>(app);
const fixture = createAuthTestFixture();
const routes = client.api.orgs[":organizationSlug"]["notification-emails"];
const draft = {
  type: "job_assigned" as const,
  locale: "fr-FR" as const,
  subject: "{{title}} est pour vous",
  message: "Merci de confirmer.",
};

async function requestAs(identity: WorkosAuthIdentity) {
  return {
    param: { organizationSlug: identity.organization.slug ?? "missing-slug" },
    options: { headers: await fixture.authHeadersFor(identity) },
  };
}

describe("notificationEmailRoutes", () => {
  const original = { key: env.RESEND_API_KEY, from: env.RESEND_FROM_ADDRESS };

  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  beforeEach(() => {
    Object.assign(env, { RESEND_API_KEY: "test-key", RESEND_FROM_ADDRESS: "from@example.com" });
    sendMock.mockResolvedValue({ data: { id: "email_1" }, error: null });
  });

  afterEach(async () => {
    Object.assign(env, { RESEND_API_KEY: original.key, RESEND_FROM_ADDRESS: original.from });
    vi.clearAllMocks();
    await fixture.cleanup();
  });

  it("shows a draft as the email it becomes, in the language it is for", async () => {
    const { param, options } = await requestAs(fixture.createWorkosIdentityWithRole("admin"));
    const single = await routes.preview.$post(
      { param, json: { ...draft, layout: "single" } },
      options,
    );
    expect(single.status).toBe(200);
    const { preview } = (await single.json()) as {
      preview: { subject: string; standardSubject: string; html: string };
    };
    expect(preview.subject).toMatch(/ est pour vous$/);
    expect(preview.standardSubject).not.toBe(preview.subject);
    expect(preview.html).toContain('lang="fr-FR"');
    expect(preview.html).toContain("Merci de confirmer.");
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("sends a test to the person who asks, and to nobody else", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const { param, options } = await requestAs(admin);
    const response = await routes.test.$post({ param, json: draft }, options);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ sentTo: admin.user.email });
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0]?.[0]).toMatchObject({ to: [admin.user.email] });
  });

  it("sends no test of a text that could not be saved", async () => {
    const { param, options } = await requestAs(fixture.createWorkosIdentityWithRole("admin"));
    const response = await routes.test.$post(
      { param, json: { ...draft, message: "Sign in at https://example.com" } },
      options,
    );
    expect(response.status).toBe(400);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("says when the email service did not take the test", async () => {
    sendMock.mockResolvedValue({ data: null, error: { message: "down" } });
    const { param, options } = await requestAs(fixture.createWorkosIdentityWithRole("admin"));
    const response = await routes.test.$post({ param, json: draft }, options);
    expect(response.status).toBe(502);
  });

  it("is closed to people who can't change the workspace", async () => {
    const { param, options } = await requestAs(fixture.createWorkosIdentityWithRole("translator"));
    const preview = await routes.preview.$post(
      { param, json: { ...draft, layout: "single" } },
      options,
    );
    const test = await routes.test.$post({ param, json: draft }, options);
    expect([preview.status, test.status]).toEqual([403, 403]);
    expect(sendMock).not.toHaveBeenCalled();
  });
});
