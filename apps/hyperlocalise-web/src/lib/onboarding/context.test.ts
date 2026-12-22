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

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const {
  redirectMock,
  withAuthMock,
  getStoredOnboardingStateMock,
  clearStoredOnboardingStateMock,
  setStoredOnboardingStateMock,
  setStoredActiveOrganizationSlugMock,
  resolveApiAuthContextFromSessionMock,
} = vi.hoisted(() => ({
  redirectMock: vi.fn((location: string) => {
    throw new Error(`redirect:${location}`);
  }),
  withAuthMock: vi.fn(),
  getStoredOnboardingStateMock: vi.fn(),
  clearStoredOnboardingStateMock: vi.fn(),
  setStoredOnboardingStateMock: vi.fn(),
  setStoredActiveOrganizationSlugMock: vi.fn(),
  resolveApiAuthContextFromSessionMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  withAuth: withAuthMock,
}));

vi.mock("@/lib/workos/onboarding-state", () => ({
  getStoredOnboardingState: getStoredOnboardingStateMock,
  clearStoredOnboardingState: clearStoredOnboardingStateMock,
  setStoredOnboardingState: setStoredOnboardingStateMock,
}));

vi.mock("@/lib/workos/active-organization", () => ({
  setStoredActiveOrganizationSlug: setStoredActiveOrganizationSlugMock,
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

describe("loadOnboardingContext", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns onboarding context when auth is missing", async () => {
    const session = {
      user: { id: "user_123", email: "person@example.com" },
      organizationId: null,
    };
    withAuthMock.mockResolvedValue(session);
    getStoredOnboardingStateMock.mockResolvedValue(null);
    resolveApiAuthContextFromSessionMock.mockResolvedValue(null);

    const { loadOnboardingContext } = await import("./context");

    await expect(loadOnboardingContext()).resolves.toEqual({
      session,
      onboardingState: null,
      auth: null,
    });
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("gives a vendor no workspace, so its onboarding steps cannot change it", async () => {
    const { VendorAccessDeniedError } = await import("@/api/auth/vendor-access");
    const session = {
      user: { id: "user_123", email: "person@example.com" },
      organizationId: "org_123",
    };
    withAuthMock.mockResolvedValue(session);
    // An onboarding state naming a workspace where the person is in a vendor team.
    getStoredOnboardingStateMock.mockResolvedValue({
      organizationSlug: "customer",
      providerSetupStatus: "pending",
    });
    resolveApiAuthContextFromSessionMock.mockRejectedValue(new VendorAccessDeniedError("customer"));

    const { loadOnboardingContext } = await import("./context");

    const context = await loadOnboardingContext();
    expect(context.auth).toBeNull();
    expect(resolveApiAuthContextFromSessionMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ allowVendor: true }),
    );
  });

  it("clears stale onboarding state when the stored org is no longer accessible", async () => {
    const session = {
      user: { id: "user_123", email: "person@example.com" },
      organizationId: null,
    };
    withAuthMock.mockResolvedValue(session);
    getStoredOnboardingStateMock.mockResolvedValue({
      organizationSlug: "stale-org",
      providerSetupStatus: "pending",
    });
    resolveApiAuthContextFromSessionMock.mockRejectedValue(new Error("organization_access_denied"));

    const { loadOnboardingContext } = await import("./context");

    await expect(loadOnboardingContext()).resolves.toEqual({
      session,
      onboardingState: null,
      auth: null,
    });
    expect(resolveApiAuthContextFromSessionMock).toHaveBeenCalledWith({
      session,
      organizationSlug: "stale-org",
    });
    expect(clearStoredOnboardingStateMock).toHaveBeenCalledOnce();
  });

  it("repairs stored onboarding slug and retries auth when the stored workspace was archived", async () => {
    const { StaleOrganizationSlugError } = await import("@/api/auth/workos-session");
    const session = {
      user: { id: "user_123", email: "person@example.com" },
      organizationId: "org_123",
    };
    const staleOnboardingState = {
      organizationSlug: "old-workspace",
      providerSetupStatus: "pending" as const,
    };
    const auth = {
      activeOrganization: { slug: "new-workspace", name: "Renamed Workspace" },
    };

    withAuthMock.mockResolvedValue(session);
    getStoredOnboardingStateMock.mockResolvedValue(staleOnboardingState);
    resolveApiAuthContextFromSessionMock
      .mockRejectedValueOnce(new StaleOrganizationSlugError("old-workspace", "new-workspace"))
      .mockResolvedValueOnce(auth);

    const { loadOnboardingContext } = await import("./context");

    await expect(loadOnboardingContext()).resolves.toEqual({
      session,
      onboardingState: {
        organizationSlug: "new-workspace",
        providerSetupStatus: "pending",
      },
      auth,
    });
    expect(setStoredOnboardingStateMock).toHaveBeenCalledWith({
      organizationSlug: "new-workspace",
      providerSetupStatus: "pending",
    });
    expect(setStoredActiveOrganizationSlugMock).toHaveBeenCalledWith(auth.activeOrganization.slug);
    expect(resolveApiAuthContextFromSessionMock).toHaveBeenNthCalledWith(2, {
      session,
      organizationSlug: "new-workspace",
    });
    expect(clearStoredOnboardingStateMock).not.toHaveBeenCalled();
  });

  it("forgets an old slug and opens the session's workspace", async () => {
    const { OrganizationSlugUnresolvableError } = await import("@/api/auth/workos-session");
    const session = {
      user: { id: "user_123", email: "person@example.com" },
      organizationId: "org_123",
    };
    const auth = { activeOrganization: { slug: "new-workspace" } };
    withAuthMock.mockResolvedValue(session);
    getStoredOnboardingStateMock.mockResolvedValue({
      organizationSlug: "old-workspace",
      providerSetupStatus: "pending" as const,
    });
    resolveApiAuthContextFromSessionMock
      .mockRejectedValueOnce(new OrganizationSlugUnresolvableError("old-workspace"))
      .mockResolvedValueOnce(auth);

    const { loadOnboardingContext } = await import("./context");

    await expect(loadOnboardingContext()).resolves.toEqual({
      session,
      onboardingState: null,
      auth,
    });
    expect(resolveApiAuthContextFromSessionMock).toHaveBeenLastCalledWith({ session });
  });

  it("clears onboarding state when slug repair still cannot resolve auth", async () => {
    const { StaleOrganizationSlugError } = await import("@/api/auth/workos-session");
    const session = {
      user: { id: "user_123", email: "person@example.com" },
      organizationId: "org_123",
    };

    withAuthMock.mockResolvedValue(session);
    getStoredOnboardingStateMock.mockResolvedValue({
      organizationSlug: "old-workspace",
      providerSetupStatus: "configured" as const,
    });
    resolveApiAuthContextFromSessionMock
      .mockRejectedValueOnce(new StaleOrganizationSlugError("old-workspace", "new-workspace"))
      .mockRejectedValueOnce(new Error("organization_access_denied"));

    const { loadOnboardingContext } = await import("./context");

    await expect(loadOnboardingContext()).resolves.toEqual({
      session,
      onboardingState: null,
      auth: null,
    });
    expect(clearStoredOnboardingStateMock).toHaveBeenCalledOnce();
  });
});
