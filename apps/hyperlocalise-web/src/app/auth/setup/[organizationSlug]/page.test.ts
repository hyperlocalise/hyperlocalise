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
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { OrganizationMembershipRole } from "@/lib/database/types";

const mocks = vi.hoisted(() => ({
  requireAppAuthContext: vi.fn(),
  getClaimDomainIntent: vi.fn(),
  workspaceHasProject: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));
vi.mock("@/lib/workos/app-auth", () => ({
  requireAppAuthContext: mocks.requireAppAuthContext,
}));
vi.mock("@/lib/linked-domains/claim-intent", () => ({
  getClaimDomainIntent: mocks.getClaimDomainIntent,
}));
vi.mock("@/lib/onboarding/workspace-has-project", () => ({
  workspaceHasProject: mocks.workspaceHasProject,
}));
vi.mock("./_components/workspace-setup-flow", () => ({
  WorkspaceSetupFlow: () => null,
}));

import WorkspaceSetupPage from "./page";

function signInAs(role: OrganizationMembershipRole) {
  mocks.requireAppAuthContext.mockResolvedValue({
    sessionUser: { id: "user_1", email: "alex@example.com", firstName: "Alex", lastName: null },
    activeOrganization: { slug: "fernway", name: "Fernway" },
    organization: { localOrganizationId: "org_1" },
    membership: { role },
  });
}

async function renderPage() {
  return (await WorkspaceSetupPage({
    params: Promise.resolve({ organizationSlug: "fernway" }),
  })) as ReactElement<Record<string, unknown>>;
}

describe("WorkspaceSetupPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getClaimDomainIntent.mockResolvedValue(null);
    mocks.workspaceHasProject.mockResolvedValue(false);
  });

  it("starts setup in a new workspace", async () => {
    signInAs("admin");
    expect((await renderPage()).props).toMatchObject({
      organizationSlug: "fernway",
      workspaceName: "Fernway",
      canImportKnowledge: true,
      canInvite: true,
    });
    expect(mocks.workspaceHasProject).toHaveBeenCalledWith("org_1");
  });

  it("sends a workspace that already has a project to its dashboard", async () => {
    signInAs("admin");
    mocks.workspaceHasProject.mockResolvedValue(true);
    await expect(renderPage()).rejects.toThrow("redirect:/org/fernway/dashboard");
  });

  it("sends someone who can't create projects to the dashboard", async () => {
    signInAs("translator");
    await expect(renderPage()).rejects.toThrow("redirect:/org/fernway/dashboard");
    expect(mocks.workspaceHasProject).not.toHaveBeenCalled();
  });

  it("finishes a domain claim first", async () => {
    signInAs("admin");
    mocks.getClaimDomainIntent.mockResolvedValue({ domainSlug: "fernway-com" });
    await expect(renderPage()).rejects.toThrow("redirect:/claim-domain/fernway-com");
  });
});
