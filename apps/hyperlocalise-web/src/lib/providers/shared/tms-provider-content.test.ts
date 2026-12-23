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

import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const runJobActionMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ tms: { runJobAction: runJobActionMock } }),
}));

import { db, schema } from "@/lib/database/client";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import {
  pullExternalTmsTaskContent,
  pushExternalTmsTranslations,
} from "@/lib/providers/shared/tms-provider-content";

async function createJobInput() {
  const suffix = randomUUID();
  const [organization] = await db
    .insert(schema.organizations)
    .values({
      workosOrganizationId: `org_${suffix}`,
      name: "Content Org",
      slug: `content-${suffix.slice(0, 8)}`,
    })
    .returning();
  await db.insert(schema.projects).values({
    id: suffix,
    organizationId: organization!.id,
    name: "TMS project",
    source: "external_tms",
    externalProviderKind: "phrase",
    externalProjectId: "p1",
  });
  return {
    organizationId: organization!.id,
    projectId: suffix,
    providerKind: "phrase" as const,
    externalJobId: "j1",
    actorUserId: "user_1",
  };
}

function translations(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    externalStringId: `k${index}`,
    locale: "fr",
    text: "Bonjour",
  }));
}

describe("external TMS job content", () => {
  beforeEach(() => {
    runJobActionMock.mockReset();
  });

  it("reads a job's content through go-svc as the actor", async () => {
    const input = await createJobInput();
    const translation = { locale: "fr", text: "Bonjour", isApproved: true };
    const unit = { externalStringId: "k1", key: "title", sourceText: "Hello" };
    const content = {
      externalJobId: "j1",
      sourceLocale: "en",
      targetLocales: ["fr"],
      units: [
        { ...unit, translations: [translation, { ...translation, isApproved: false }] },
        { ...unit, externalStringId: "k2", translations: [] },
      ],
    };
    runJobActionMock.mockResolvedValue({ content });

    const result = await pullExternalTmsTaskContent(input);

    expect(runJobActionMock).toHaveBeenCalledWith("content", {
      organizationId: input.organizationId,
      jobId: "ext:phrase:p1:j1",
      actorUserId: "user_1",
      translations: undefined,
    });
    expect(result.content).toEqual(content);
    expect(result.counts).toEqual({
      unitsDiscovered: 2,
      translationsDiscovered: 2,
      approvedTranslations: 1,
    });
  });

  it("throws what go-svc says is wrong", async () => {
    const input = await createJobInput();
    runJobActionMock.mockRejectedValueOnce(
      new GoSvcClientError({
        status: 401,
        code: "phrase_auth_invalid",
        message: "Phrase credentials are invalid.",
      }),
    );
    await expect(pullExternalTmsTaskContent(input)).rejects.toThrow(
      "Phrase credentials are invalid.",
    );

    runJobActionMock.mockRejectedValueOnce(
      new GoSvcClientError({ status: 404, code: "job_not_found", message: "Job not found" }),
    );
    await expect(pullExternalTmsTaskContent(input)).rejects.toThrow("The job was not found");
  });

  it("saves in chunks and keeps what an earlier chunk saved", async () => {
    const input = await createJobInput();
    const failure = { externalStringId: "k1", locale: "fr", message: "Locked" };
    runJobActionMock.mockResolvedValueOnce({ failures: [failure] }).mockRejectedValueOnce(
      new GoSvcClientError({
        status: 503,
        code: "tms_provider_unavailable",
        message: "Try later",
      }),
    );

    const result = await pushExternalTmsTranslations({ ...input, translations: translations(201) });

    expect(runJobActionMock.mock.calls.map(([, body]) => body.translations.length)).toEqual([
      200, 1,
    ]);
    expect(result).toMatchObject({
      status: "failed",
      counts: { translationsRequested: 201, translationsUploaded: 199, translationsFailed: 2 },
      failures: [failure, { externalStringId: "k200", locale: "fr", message: "Try later" }],
    });
  });

  it("throws when the first chunk was not saved", async () => {
    const input = await createJobInput();
    runJobActionMock.mockRejectedValue(
      new GoSvcClientError({ status: 409, code: "tms_not_connected", message: "Connect" }),
    );
    await expect(
      pushExternalTmsTranslations({ ...input, translations: translations(201) }),
    ).rejects.toThrow("Connect");
    expect(runJobActionMock).toHaveBeenCalledOnce();
  });
});
