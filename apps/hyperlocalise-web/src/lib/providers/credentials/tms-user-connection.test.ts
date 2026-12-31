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
import { describe, expect, it, vi } from "vite-plus/test";

import { ApiResponseError } from "@/lib/api-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { err, ok } from "@/lib/primitives/result/results";

import {
  formatTmsUserConnectProviderLabel,
  getStoredTmsUserConnectCta,
  getTmsUserConnectCtaState,
  isTmsUserConnectionRequiredError,
  tmsUserConnectionRequiredMessage,
} from "./tms-user-connection";

const { getCrowdinUserConnectionMock } = vi.hoisted(() => ({
  getCrowdinUserConnectionMock: vi.fn(),
}));

vi.mock("@/lib/providers/credentials/organization-external-tms-provider-credentials", () => ({
  OAUTH_AUTH_MODE: "oauth",
  PAT_AUTH_MODE: "pat",
  crowdinUsesPerUserAuth: (authMode: string) => authMode === "oauth" || authMode === "pat",
  getActiveOrganizationExternalTmsProviderCredentialRow: vi.fn(),
}));

vi.mock("@/lib/providers/adapters/crowdin/crowdin-auth", () => ({
  crowdinAuth: {
    getUserConnection: (...args: unknown[]) => getCrowdinUserConnectionMock(...args),
  },
}));

vi.mock("@/lib/providers/adapters/phrase/phrase-auth", () => ({
  getPhraseUserConnection: vi.fn(),
}));

vi.mock("@/lib/providers/credentials/tms-member-accounts", () => ({
  getTmsMemberAccountStatus: vi.fn(),
}));

import { getPhraseUserConnection } from "@/lib/providers/adapters/phrase/phrase-auth";
import { getActiveOrganizationExternalTmsProviderCredentialRow } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import { getTmsMemberAccountStatus } from "@/lib/providers/credentials/tms-member-accounts";

describe("getTmsUserConnectCtaState", () => {
  it("returns no CTA when there is no active integration", async () => {
    vi.mocked(getActiveOrganizationExternalTmsProviderCredentialRow).mockResolvedValue(null);

    await expect(
      getTmsUserConnectCtaState({ organizationId: "org-1", userId: "user-1" }),
    ).resolves.toEqual({ showConnectCta: false });
  });

  it("returns connect CTA for Crowdin OAuth without a user link", async () => {
    vi.mocked(getActiveOrganizationExternalTmsProviderCredentialRow).mockResolvedValue({
      providerKind: "crowdin",
      authMode: "oauth",
      displayName: "My Crowdin",
    } as never);
    getCrowdinUserConnectionMock.mockResolvedValue(null);

    await expect(
      getTmsUserConnectCtaState({ organizationId: "org-1", userId: "user-1" }),
    ).resolves.toEqual({
      showConnectCta: true,
      providerKind: "crowdin",
      providerDisplayName: "My Crowdin",
      connectMethod: "oauth",
    });
  });

  it("returns connect CTA for Crowdin PAT without a user link", async () => {
    vi.mocked(getActiveOrganizationExternalTmsProviderCredentialRow).mockResolvedValue({
      providerKind: "crowdin",
      authMode: "pat",
      displayName: "My Crowdin",
    } as never);
    getCrowdinUserConnectionMock.mockResolvedValue(null);

    await expect(
      getTmsUserConnectCtaState({ organizationId: "org-1", userId: "user-1" }),
    ).resolves.toEqual({
      showConnectCta: true,
      providerKind: "crowdin",
      providerDisplayName: "My Crowdin",
      connectMethod: "pat",
    });
  });

  it("returns no CTA when Crowdin user is already linked", async () => {
    vi.mocked(getActiveOrganizationExternalTmsProviderCredentialRow).mockResolvedValue({
      providerKind: "crowdin",
      authMode: "oauth",
      displayName: "Crowdin",
    } as never);
    getCrowdinUserConnectionMock.mockResolvedValue({ id: "conn-1" } as never);

    await expect(
      getTmsUserConnectCtaState({ organizationId: "org-1", userId: "user-1" }),
    ).resolves.toEqual({ showConnectCta: false });
  });

  it("returns connect CTA for Phrase OAuth without a user link", async () => {
    vi.mocked(getActiveOrganizationExternalTmsProviderCredentialRow).mockResolvedValue({
      providerKind: "phrase",
      authMode: "oauth",
      displayName: "My Phrase",
    } as never);
    vi.mocked(getPhraseUserConnection).mockResolvedValue(null);

    await expect(
      getTmsUserConnectCtaState({ organizationId: "org-1", userId: "user-1" }),
    ).resolves.toEqual({
      showConnectCta: true,
      providerKind: "phrase",
      providerDisplayName: "My Phrase",
      connectMethod: "oauth",
    });
  });

  it("returns no CTA when Phrase user is already linked", async () => {
    vi.mocked(getActiveOrganizationExternalTmsProviderCredentialRow).mockResolvedValue({
      providerKind: "phrase",
      authMode: "oauth",
      displayName: "Phrase",
    } as never);
    vi.mocked(getPhraseUserConnection).mockResolvedValue({ id: "conn-1" } as never);

    await expect(
      getTmsUserConnectCtaState({ organizationId: "org-1", userId: "user-1" }),
    ).resolves.toEqual({ showConnectCta: false });
  });

  describe("accounts in WorkOS Pipes", () => {
    const lokaliseAccount = {
      providerKind: "lokalise",
      providerDisplayName: "My Lokalise",
      connectMethod: "oauth",
      pipesProvider: "lokalise",
    };

    it.each([
      ["no account", { connected: false, needsReauthorization: false }, true],
      ["an ended sign-in", { connected: true, needsReauthorization: true }, true],
      ["an account", { connected: true, needsReauthorization: false }, false],
    ])("with %s", async (_name, status, asksToConnect) => {
      vi.mocked(getActiveOrganizationExternalTmsProviderCredentialRow).mockResolvedValue({
        providerKind: "lokalise",
        displayName: "My Lokalise",
        baseUrl: null,
      } as never);
      vi.mocked(getTmsMemberAccountStatus).mockResolvedValue(ok({ ...status, apiKeyLast4: null }));

      await expect(
        getTmsUserConnectCtaState({ organizationId: "org-1", userId: "user-1" }),
      ).resolves.toEqual(
        asksToConnect
          ? { showConnectCta: true, ...lokaliseAccount }
          : { showConnectCta: false, account: lokaliseAccount },
      );
    });

    it("does not ask to connect when WorkOS does not answer", async () => {
      vi.mocked(getActiveOrganizationExternalTmsProviderCredentialRow).mockResolvedValue({
        providerKind: "smartling",
        displayName: "",
        baseUrl: null,
      } as never);
      vi.mocked(getTmsMemberAccountStatus).mockResolvedValue(
        err({ code: "pipes_unavailable", message: "Down" }),
      );
      const member = { organizationId: "org-1", userId: "user-1" };

      await expect(getTmsUserConnectCtaState(member)).resolves.toEqual({ showConnectCta: false });
      // A page does not wait for WorkOS at all.
      await expect(getStoredTmsUserConnectCta(member)).resolves.toBeUndefined();
    });
  });
});

describe("tms user connection helpers", () => {
  it("formats provider labels and messages", () => {
    expect(formatTmsUserConnectProviderLabel("crowdin")).toBe("Crowdin");
    expect(formatTmsUserConnectProviderLabel("phrase")).toBe("Phrase");
    expect(tmsUserConnectionRequiredMessage("crowdin", "jobs")).toBe(
      "Connect Crowdin to view provider jobs.",
    );
    expect(tmsUserConnectionRequiredMessage("phrase", "files")).toBe(
      "Connect Phrase to view provider files.",
    );
  });

  it("detects user connection required API errors", () => {
    const error = new ApiResponseError("Connect Crowdin", {
      code: "crowdin_user_connection_required",
      status: 401,
    });
    expect(isTmsUserConnectionRequiredError(error)).toBe(true);
    const phraseError = new ApiResponseError("Connect Phrase", {
      code: "phrase_user_connection_required",
      status: 401,
    });
    expect(isTmsUserConnectionRequiredError(phraseError)).toBe(true);
    const refusedKey = new GoSvcClientError({
      code: "smartling_auth_invalid",
      message: "Refused",
      status: 401,
    });
    expect(isTmsUserConnectionRequiredError(refusedKey)).toBe(true);
    expect(isTmsUserConnectionRequiredError(new Error("other"))).toBe(false);
  });
});
