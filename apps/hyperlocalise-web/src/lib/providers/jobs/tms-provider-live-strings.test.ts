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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ok } from "@/lib/primitives/result/results";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

const { credentialMock, runStringActionMock } = vi.hoisted(() => ({
  credentialMock: vi.fn(),
  runStringActionMock: vi.fn(),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ tms: { runStringAction: runStringActionMock } }),
}));
vi.mock("@/lib/providers/credentials/organization-external-tms-provider-credentials", () => ({
  getActiveOrganizationExternalTmsProviderCredentialRow: credentialMock,
}));

import {
  getTmsProviderLiveCatFile,
  getTmsProviderLiveCatLabels,
  getTmsProviderLiveCatSegmentComments,
  getTmsProviderLiveCatSegmentTarget,
  getTmsProviderLiveContentEditorAllFiles,
  resolveTmsProviderLiveCatComment,
  saveTmsProviderLiveCatComment,
  saveTmsProviderLiveCatTranslation,
  setTmsProviderLiveCatStringsHidden,
} from "./tms-provider-live-strings";

const connection = {
  organizationId: "org",
  providerKind: "crowdin",
  credentialId: "cred",
  actorUserId: "user",
};
const actor = { actorUserId: "user" };

function refuse(code: string, message = "No") {
  runStringActionMock.mockRejectedValue(new GoSvcClientError({ code, message, status: 400 }));
}

beforeEach(() => {
  runStringActionMock.mockReset();
  credentialMock.mockReset();
  credentialMock.mockResolvedValue({ id: "cred", providerKind: "crowdin" });
});

describe("tms-provider-live-strings", () => {
  const pagination = {
    paginated: true,
    offset: 50,
    limit: 50,
    search: "hero",
    queueFilter: "untranslated" as const,
  };

  it("lists a file's strings through go-svc", async () => {
    const list = { sourcePath: "home.json", filename: "home.json", segments: [] };
    runStringActionMock.mockResolvedValue(list);

    await expect(
      getTmsProviderLiveCatFile("org", "42", "home.json", "fr", {
        ...actor,
        externalResourceId: "101",
        resourceType: "file",
        canEditTranslations: true,
        pagination,
      }),
    ).resolves.toEqual(ok({ ...list, canEditTranslations: true }));
    expect(runStringActionMock).toHaveBeenCalledWith("list", {
      ...connection,
      externalProjectId: "42",
      sourcePath: "home.json",
      targetLocale: "fr",
      externalResourceId: "101",
      resourceType: "file",
      list: pagination,
    });
  });

  it("returns null for a file the TMS does not have", async () => {
    refuse("tms_file_not_found");
    await expect(
      getTmsProviderLiveCatFile("org", "42", "gone.json", "fr", {
        ...actor,
        canEditTranslations: true,
        pagination,
      }),
    ).resolves.toEqual(ok(null));
  });

  it("lists strings across files as All Files", async () => {
    runStringActionMock.mockResolvedValue({ provider: null, segments: [] });

    await expect(
      getTmsProviderLiveContentEditorAllFiles("org", "42", "fr", {
        ...actor,
        canEditTranslations: false,
        pagination,
        sourcePaths: ["home.json"],
      }),
    ).resolves.toEqual(
      ok({
        sourcePath: "*",
        filename: "All Files",
        provider: null,
        segments: [],
        canEditTranslations: false,
      }),
    );
    expect(runStringActionMock).toHaveBeenCalledWith("list-project", {
      ...connection,
      externalProjectId: "42",
      targetLocale: "fr",
      sourcePaths: ["home.json"],
      list: pagination,
    });

    refuse("crowdin_cat_all_files_query_too_large");
    await expect(
      getTmsProviderLiveContentEditorAllFiles("org", "42", "fr", {
        ...actor,
        canEditTranslations: false,
        pagination,
      }),
    ).resolves.toMatchObject({ error: { code: "crowdin_cat_all_files_query_too_large" } });
  });

  it("lists labels", async () => {
    runStringActionMock.mockResolvedValue({ labels: [{ id: "3", title: "Legal" }] });
    await expect(getTmsProviderLiveCatLabels("org", "42", actor)).resolves.toEqual(
      ok([{ id: "3", title: "Legal" }]),
    );
  });

  it("reads a string's translation through go-svc", async () => {
    const translation = { text: "Bonjour", externalTranslationId: "9", isApproved: true };
    runStringActionMock.mockResolvedValue({ translation });

    await expect(
      getTmsProviderLiveCatSegmentTarget("org", "42", "home.json", "fr", "1001", {
        ...actor,
        externalResourceId: "101",
        resourceType: "file",
      }),
    ).resolves.toEqual(ok(translation));
    expect(runStringActionMock).toHaveBeenCalledWith("translation", {
      ...connection,
      externalProjectId: "42",
      sourcePath: "home.json",
      targetLocale: "fr",
      externalStringId: "1001",
      externalResourceId: "101",
      resourceType: "file",
    });
  });

  it("sends an issue with its type", async () => {
    runStringActionMock.mockResolvedValue({ comment: { externalCommentId: "3" } });

    await saveTmsProviderLiveCatComment(
      "org",
      "42",
      "home.json",
      {
        targetLocale: "fr",
        externalStringId: "1001",
        externalResourceId: null,
        text: "Wrong",
        type: "issue",
        issueType: "source_mistake",
      },
      actor,
    );
    expect(runStringActionMock).toHaveBeenCalledWith("add-comment", {
      ...connection,
      externalProjectId: "42",
      sourcePath: "home.json",
      targetLocale: "fr",
      externalStringId: "1001",
      externalResourceId: undefined,
      text: "Wrong",
      commentType: "issue",
      issueType: "source_mistake",
    });
  });

  it("resolves an issue and hides strings", async () => {
    runStringActionMock.mockResolvedValue({ comment: { externalCommentId: "3" }, updatedCount: 2 });

    await expect(resolveTmsProviderLiveCatComment("org", "42", "3", actor)).resolves.toEqual(
      ok({
        externalCommentId: "3",
      }),
    );
    await expect(
      setTmsProviderLiveCatStringsHidden(
        "org",
        "42",
        { externalStringIds: ["1", "2"], isHidden: true },
        actor,
      ),
    ).resolves.toEqual(ok({ updatedCount: 2, isHidden: true }));
  });

  it("answers a missing file as each caller expects", async () => {
    refuse("tms_file_not_found");
    const save = { targetLocale: "fr", externalStringId: "1", text: "x" };

    await expect(
      getTmsProviderLiveCatSegmentTarget("org", "42", "gone.json", "fr", "1"),
    ).resolves.toEqual(ok("not_found"));
    await expect(
      getTmsProviderLiveCatSegmentComments("org", "42", "gone.json", "fr", "1"),
    ).resolves.toEqual(ok([]));
    await expect(
      saveTmsProviderLiveCatTranslation("org", "42", "gone.json", save),
    ).resolves.toEqual(ok(null));
    await expect(saveTmsProviderLiveCatComment("org", "42", "gone.json", save)).resolves.toEqual(
      ok(null),
    );
  });

  it("keeps go-svc's code and message for the route to answer with", async () => {
    refuse("crowdin_translation_update_rejected", "Crowdin rejected it.");

    await expect(
      saveTmsProviderLiveCatTranslation("org", "42", "home.json", {
        targetLocale: "fr",
        externalStringId: "1",
        text: "x",
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        name: "TmsProviderLiveError",
        code: "crowdin_translation_update_rejected",
        message: "Crowdin rejected it.",
      },
    });
  });

  it("rethrows a failure it doesn't know", async () => {
    runStringActionMock.mockRejectedValue(new Error("bug"));
    await expect(resolveTmsProviderLiveCatComment("org", "42", "3")).rejects.toThrow("bug");
  });

  it("refuses when no TMS is connected", async () => {
    credentialMock.mockResolvedValue(null);

    await expect(resolveTmsProviderLiveCatComment("org", "42", "3")).resolves.toMatchObject({
      ok: false,
      error: {
        code: "no_active_tms_provider",
      },
    });
    expect(runStringActionMock).not.toHaveBeenCalled();
  });
});
