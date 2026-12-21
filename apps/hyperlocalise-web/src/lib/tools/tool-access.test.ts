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

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";

import { toolCanAccessStoredFile } from "@/lib/tools/tool-access";
import type { ToolContext } from "@/lib/tools/types";

const fixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

describe("tool stored file access", () => {
  it("allows members to access their own organization-scoped stored files", async () => {
    const identity = fixture.createWorkosIdentityWithRole("member");
    await fixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;

    const ctx: ToolContext = {
      conversationId: "conv_test",
      organizationId: auth.activeOrganization.localOrganizationId,
      localUserId: auth.user.localUserId,
      membershipRole: "member",
      projectId: null,
      db,
    };

    await expect(
      toolCanAccessStoredFile(ctx, {
        id: "file_test",
        organizationId: ctx.organizationId,
        projectId: null,
        createdByUserId: auth.user.localUserId,
        sourceInteractionId: null,
      }),
    ).resolves.toBe(true);
  });

  it("denies members access to another user's organization-scoped stored files", async () => {
    const uploader = fixture.createWorkosIdentityWithRole("member");
    await fixture.authHeadersFor(uploader);
    const uploaderAuth = globalThis.__testApiAuthContext!;

    const otherMember = fixture.createWorkosIdentityForOrganization(
      uploader.organization,
      "member",
    );
    await fixture.authHeadersFor(otherMember);
    const otherAuth = globalThis.__testApiAuthContext!;

    const ctx: ToolContext = {
      conversationId: "conv_test",
      organizationId: otherAuth.activeOrganization.localOrganizationId,
      localUserId: otherAuth.user.localUserId,
      membershipRole: "member",
      projectId: null,
      db,
    };

    await expect(
      toolCanAccessStoredFile(ctx, {
        id: "file_test",
        organizationId: ctx.organizationId,
        projectId: null,
        createdByUserId: uploaderAuth.user.localUserId,
        sourceInteractionId: null,
      }),
    ).resolves.toBe(false);
  });

  it("opens files of the member's other chats, not of someone else's", async () => {
    const identity = fixture.createWorkosIdentityWithRole("member");
    await fixture.authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const organizationId = auth.activeOrganization.localOrganizationId;
    const ctx: ToolContext = {
      conversationId: "conv_test",
      organizationId,
      localUserId: auth.user.localUserId,
      membershipRole: "member",
      projectId: null,
      db,
    };

    const fileOfChatStartedBy = async (senderEmail: string) => {
      const [chat] = await db
        .insert(schema.interactions)
        .values({ organizationId, source: "chat_ui", title: "Chat" })
        .returning();
      await db
        .insert(schema.interactionMessages)
        .values({ interactionId: chat!.id, senderType: "user", senderEmail, text: "hi" });
      return {
        id: "file_test",
        organizationId,
        projectId: null,
        createdByUserId: null,
        sourceInteractionId: chat!.id,
      };
    };

    await expect(
      toolCanAccessStoredFile(ctx, await fileOfChatStartedBy(auth.user.email)),
    ).resolves.toBe(true);
    await expect(
      toolCanAccessStoredFile(ctx, await fileOfChatStartedBy("teammate@example.com")),
    ).resolves.toBe(false);
  });
});
