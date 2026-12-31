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
import type { ReadonlyRequestCookies } from "flags";
import type { IntlShape } from "react-intl";

import { buildGlobalNavigationGroups } from "@/components/app-shell/navigation-config";
import {
  DISABLED_WORKSPACE_FEATURE_FLAGS,
  WORKSPACE_AUTOMATIONS_FLAG,
  WORKSPACE_KNOWLEDGE_FLAG,
} from "@/lib/flags/workos-flag-entities";
import {
  filterNavigationByWorkspaceFlags,
  annotateNavigationByWorkspaceFlags,
  groupPreviewNavigationGroups,
} from "@/lib/flags/workspace-flag-navigation";
import { getIntlShape } from "@/lib/app-i18n/intl";

const isEnabled = vi.fn();
const waitUntilReady = vi.fn().mockResolvedValue(undefined);

vi.mock("@workos-inc/authkit-nextjs", () => ({
  getFeatureFlagsRuntimeClient: () => ({
    isEnabled,
    on: vi.fn(),
    waitUntilReady,
  }),
}));

vi.mock("@/lib/workos/config", () => ({
  getWorkosAuthKitConfig: () => ({
    apiKey: "sk_test",
    clientId: "client_test",
    redirectUri: "http://localhost:3000/auth/callback",
    cookiePassword: "test-workos-cookie-password-at-least-32-chars",
  }),
}));

describe("waitForWorkosFeatureFlags", () => {
  beforeEach(() => {
    vi.resetModules();
    waitUntilReady.mockReset();
  });

  it("resolves once the flags are downloaded, with the caller's time limit", async () => {
    waitUntilReady.mockResolvedValue(undefined);

    const { waitForWorkosFeatureFlags } = await import("./workos-adapter");

    await expect(waitForWorkosFeatureFlags({ timeoutMs: 10_000 })).resolves.toBe(true);
    expect(waitUntilReady).toHaveBeenCalledWith({ timeoutMs: 10_000 });
  });

  it("rejects when the flags cannot be downloaded in time", async () => {
    waitUntilReady.mockRejectedValue(new Error("waitUntilReady timed out"));

    const { waitForWorkosFeatureFlags } = await import("./workos-adapter");

    await expect(waitForWorkosFeatureFlags({ timeoutMs: 10 })).rejects.toThrow("timed out");
  });
});

describe("readWorkosFeatureFlag", () => {
  beforeEach(() => {
    vi.resetModules();
    isEnabled.mockReset();
  });

  it("asks the runtime client with the organization and user ids", async () => {
    isEnabled.mockResolvedValue(true);

    const { readWorkosFeatureFlag } = await import("./workos-adapter");

    await expect(
      readWorkosFeatureFlag(WORKSPACE_KNOWLEDGE_FLAG, { organization: { id: "org_123" } }),
    ).resolves.toBe(true);
    expect(isEnabled).toHaveBeenCalledWith(WORKSPACE_KNOWLEDGE_FLAG, {
      organizationId: "org_123",
      userId: undefined,
    });
  });

  it("lets a failed check through instead of answering false", async () => {
    isEnabled.mockRejectedValue(new Error("evaluation failed"));

    const { readWorkosFeatureFlag } = await import("./workos-adapter");

    await expect(
      readWorkosFeatureFlag(WORKSPACE_KNOWLEDGE_FLAG, { organization: { id: "org_123" } }),
    ).rejects.toThrow("evaluation failed");
  });
});

describe("workosAdapter", () => {
  beforeEach(() => {
    vi.resetModules();
    isEnabled.mockReset();
    waitUntilReady.mockClear();
    waitUntilReady.mockResolvedValue(undefined);
  });

  function createMockCookies(): ReadonlyRequestCookies {
    return {
      get: () => undefined,
      getAll: () => [],
      has: () => false,
      size: 0,
      [Symbol.iterator]: () => [][Symbol.iterator](),
    } as unknown as ReadonlyRequestCookies;
  }
  it("checks external TMS access for the organization alone", async () => {
    isEnabled.mockResolvedValue(true);
    const { externalTmsEnabled } = await import("./workspace-flags");
    await expect(externalTmsEnabled("org_tms")).resolves.toBe(true);
    expect(isEnabled).toHaveBeenCalledWith("workspace-external-tms", {
      organizationId: "org_tms",
      userId: undefined,
    });
    await expect(externalTmsEnabled("")).resolves.toBe(false);
  });

  it("passes organization and user ids to the WorkOS runtime client", async () => {
    isEnabled.mockResolvedValue(true);

    const { createWorkosAdapter } = await import("./workos-adapter");
    const adapter = createWorkosAdapter()();
    const enabled = await adapter.decide({
      key: WORKSPACE_AUTOMATIONS_FLAG,
      entities: {
        user: { id: "user_123" },
        organization: { id: "org_456" },
      },
      headers: new Headers(),
      cookies: createMockCookies(),
    });

    expect(enabled).toBe(true);
    expect(waitUntilReady).toHaveBeenCalledTimes(1);
    expect(waitUntilReady).toHaveBeenCalledWith({ timeoutMs: 2_000 });
    expect(isEnabled).toHaveBeenCalledWith(WORKSPACE_AUTOMATIONS_FLAG, {
      organizationId: "org_456",
      userId: "user_123",
    });
  });

  it("waits for feature flag readiness only once per process", async () => {
    isEnabled.mockResolvedValue(false);

    const { createWorkosAdapter } = await import("./workos-adapter");
    const adapter = createWorkosAdapter()();
    const decideArgs = {
      key: WORKSPACE_AUTOMATIONS_FLAG,
      entities: {
        user: { id: "user_123" },
        organization: { id: "org_456" },
      },
      headers: new Headers(),
      cookies: createMockCookies(),
    };

    await adapter.decide(decideArgs);
    await adapter.decide({ ...decideArgs, key: WORKSPACE_KNOWLEDGE_FLAG });

    expect(waitUntilReady).toHaveBeenCalledTimes(1);
    expect(isEnabled).toHaveBeenCalledTimes(2);
  });

  it("returns false when isEnabled rejects", async () => {
    isEnabled.mockRejectedValue(new Error("WorkOS API error"));

    const { createWorkosAdapter } = await import("./workos-adapter");
    const adapter = createWorkosAdapter()();
    const enabled = await adapter.decide({
      key: WORKSPACE_AUTOMATIONS_FLAG,
      entities: {
        user: { id: "user_123" },
        organization: { id: "org_456" },
      },
      headers: new Headers(),
      cookies: createMockCookies(),
    });

    expect(enabled).toBe(false);
  });

  it("returns false when WorkOS is disabled", async () => {
    vi.resetModules();
    vi.doMock("@/lib/workos/config", () => ({
      getWorkosAuthKitConfig: () => null,
    }));

    const { createWorkosAdapter } = await import("./workos-adapter");
    const adapter = createWorkosAdapter()();
    const enabled = await adapter.decide({
      key: WORKSPACE_KNOWLEDGE_FLAG,
      entities: {
        user: { id: "user_123" },
        organization: { id: "org_456" },
      },
      headers: new Headers(),
      cookies: createMockCookies(),
    });

    expect(enabled).toBe(false);
    expect(isEnabled).not.toHaveBeenCalled();

    vi.doUnmock("@/lib/workos/config");
    vi.resetModules();
  });
});

const intl = getIntlShape("en") as IntlShape;

describe("annotateNavigationByWorkspaceFlags", () => {
  it("marks Queries, Guideline, and Automations as preview when workspace flags are disabled", () => {
    const groups = buildGlobalNavigationGroups("acme", intl);
    const annotated = annotateNavigationByWorkspaceFlags(groups, {
      aiFeatures: false,
      aiDisabled: false,
      automations: false,
      knowledge: false,
      visualMock: false,
      visualWorkflows: false,
      queriesBoard: false,
      domainSearchData: false,
      glossarySearch: false,
      uxAudit: false,
      externalTms: false,
    });

    const queriesItem = annotated
      .flatMap((group) => group.items)
      .find((item) => item.label === "Queries");
    const guidelineItem = annotated
      .flatMap((group) => group.items)
      .find((item) => item.label === "Guideline");
    const reportsItem = annotated
      .flatMap((group) => group.items)
      .find((item) => item.label === "Reports");
    const automationsItem = annotated
      .flatMap((group) => group.items)
      .find((item) => item.label === "Automations");

    expect(queriesItem?.preview).toBe(true);
    expect(guidelineItem?.preview).toBe(true);
    expect(reportsItem?.preview).toBeUndefined();
    expect(automationsItem?.preview).toBe(true);
  });

  it("leaves UX audit out until its flag is on", () => {
    const groups = buildGlobalNavigationGroups("acme", intl);
    const labels = (uxAudit: boolean) =>
      annotateNavigationByWorkspaceFlags(groups, { ...DISABLED_WORKSPACE_FEATURE_FLAGS, uxAudit })
        .flatMap((group) => group.items)
        .map((item) => item.label);

    expect(labels(false)).not.toContain("UX audit");
    expect(labels(true)).toContain("UX audit");
  });

  it("clears preview badges when workspace flags are enabled", () => {
    const groups = buildGlobalNavigationGroups("acme", intl);
    const annotated = annotateNavigationByWorkspaceFlags(groups, {
      aiFeatures: true,
      aiDisabled: false,
      automations: true,
      knowledge: true,
      visualMock: true,
      visualWorkflows: true,
      queriesBoard: true,
      domainSearchData: true,
      glossarySearch: true,
      uxAudit: true,
      externalTms: true,
    });

    const flaggedItems = annotated
      .flatMap((group) => group.items)
      .filter((item) => item.featureFlagKey);

    expect(flaggedItems.every((item) => item.preview !== true)).toBe(true);
  });
});

describe("filterNavigationByWorkspaceFlags", () => {
  it("removes Queries and Guideline when workspace flags are disabled", () => {
    const groups = buildGlobalNavigationGroups("acme", intl);
    const filtered = filterNavigationByWorkspaceFlags(groups, {
      aiFeatures: false,
      aiDisabled: false,
      automations: false,
      knowledge: false,
      visualMock: false,
      visualWorkflows: false,
      queriesBoard: false,
      domainSearchData: false,
      glossarySearch: false,
      uxAudit: false,
      externalTms: false,
    });

    const itemLabels = filtered.flatMap((group) => group.items.map((item) => item.label));

    expect(itemLabels).not.toContain("Queries");
    expect(itemLabels).not.toContain("Guideline");
    expect(itemLabels).toContain("Reports");
    expect(itemLabels).not.toContain("Automations");
    expect(itemLabels).not.toContain("AI Engine");
    expect(itemLabels).not.toContain("Domains");
    expect(itemLabels).toContain("New Request");
    expect(itemLabels).toContain("Projects");
    expect(itemLabels).toContain("Settings");
  });

  it("keeps Queries, Reports, Guideline, and Automations when workspace flags are enabled", () => {
    const groups = buildGlobalNavigationGroups("acme", intl);
    const filtered = filterNavigationByWorkspaceFlags(groups, {
      aiFeatures: true,
      aiDisabled: false,
      automations: true,
      knowledge: true,
      visualMock: true,
      visualWorkflows: true,
      queriesBoard: true,
      domainSearchData: true,
      glossarySearch: true,
      uxAudit: true,
      externalTms: true,
    });

    const itemLabels = filtered.flatMap((group) => group.items.map((item) => item.label));

    expect(itemLabels).toContain("New Request");
    expect(itemLabels).toContain("Guideline");
    expect(itemLabels).toContain("Queries");
    expect(itemLabels).toContain("Reports");
    expect(itemLabels).toContain("Automations");
    expect(itemLabels).not.toContain("Domains");
    expect(itemLabels).not.toContain("AI Engine");
  });
});

describe("groupPreviewNavigationGroups", () => {
  it("moves preview items into a Try section and leaves enabled items in place", () => {
    const groups = annotateNavigationByWorkspaceFlags(buildGlobalNavigationGroups("acme", intl), {
      aiFeatures: false,
      aiDisabled: false,
      automations: false,
      knowledge: false,
      visualMock: false,
      visualWorkflows: false,
      queriesBoard: false,
      domainSearchData: false,
      glossarySearch: false,
      uxAudit: false,
      externalTms: false,
    });
    const grouped = groupPreviewNavigationGroups(groups, "Try");

    const tryGroup = grouped.find((group) => group.label === "Try");
    const workspaceGroup = grouped.find((group) => group.label === "Workspace");
    const promotedLabels = grouped[0]?.items.map((item) => item.label) ?? [];

    expect(tryGroup?.items.map((item) => item.label)).toEqual([
      "Queries",
      "Automations",
      "Guideline",
    ]);
    expect(workspaceGroup?.items.map((item) => item.label)).not.toContain("Queries");
    expect(workspaceGroup?.items.map((item) => item.label)).toContain("Inbox");
    expect(workspaceGroup?.items.map((item) => item.label)).toContain("QA");
    expect(promotedLabels).toContain("New Request");
    expect(promotedLabels).toContain("Overview");
    expect(promotedLabels).toContain("Projects");
    expect(workspaceGroup?.items.map((item) => item.label)).toContain("Reports");
  });

  it("omits the Try section when no items are in preview", () => {
    const groups = annotateNavigationByWorkspaceFlags(buildGlobalNavigationGroups("acme", intl), {
      aiFeatures: true,
      aiDisabled: false,
      automations: true,
      knowledge: true,
      visualMock: true,
      visualWorkflows: true,
      queriesBoard: true,
      domainSearchData: true,
      glossarySearch: true,
      uxAudit: true,
      externalTms: true,
    });
    const grouped = groupPreviewNavigationGroups(groups, "Try");

    expect(grouped.some((group) => group.label === "Try")).toBe(false);
    expect(grouped.flatMap((group) => group.items.map((item) => item.label))).toContain("Queries");
    expect(grouped.flatMap((group) => group.items.map((item) => item.label))).toContain(
      "Guideline",
    );
  });
});
