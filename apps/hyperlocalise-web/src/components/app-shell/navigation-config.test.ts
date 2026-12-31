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
import { describe, expect, it } from "vite-plus/test";
import type { IntlShape } from "react-intl";

import { getIntlShape } from "@/lib/app-i18n/intl";

import {
  WORKSPACE_AUTOMATIONS_FLAG,
  WORKSPACE_KNOWLEDGE_FLAG,
  WORKSPACE_QUERIES_BOARD_FLAG,
} from "@/lib/flags/workos-flag-entities";
import { RELEASE_CAT_ALL_FILES_FLAG } from "@/lib/flags/release-flag-keys";
import { NotePencilIcon } from "@phosphor-icons/react/ssr";
import { encodeProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import {
  buildAutomationsPath,
  buildDomainNavigationItems,
  buildGlobalNavigationGroups,
  buildHyperlabNavigationItems,
  buildHyperlabPath,
  buildOrganizationPath,
  buildProjectNavigationGroups,
  buildProjectNavigationItems,
  buildProjectPath,
  buildTeamPath,
  buildDomainPath,
  isInboxNewRequestPath,
  isNavigationItemActive,
  isOrganizationSettingsPath,
  parseDomainRoute,
  parseHyperlabRoute,
  isExternalTmsRoute,
  parseProjectRoute,
  parseContentEditorRoute,
  parseTeamRoute,
  stripAppLocalePrefix,
} from "./navigation-config";

const intl = getIntlShape("en") as IntlShape;

describe("navigation-config", () => {
  it("encodes external project ids as one path segment and parses them back", () => {
    const projectId = "ext:crowdin:902807";
    const path = buildProjectPath("hyperlocalise", projectId, "files");

    expect(path).toBe("/org/hyperlocalise/projects/ext%3Acrowdin%3A902807/files");
    expect(parseProjectRoute(path)).toEqual({
      organizationSlug: "hyperlocalise",
      projectId,
      section: "files",
    });
  });

  it("parses project routes with a locale prefix", () => {
    const projectId = "proj_1";

    expect(parseProjectRoute("/en/org/acme/projects/proj_1")).toEqual({
      organizationSlug: "acme",
      projectId,
      section: null,
    });
    expect(parseProjectRoute("/en/org/acme/projects/proj_1/files")).toEqual({
      organizationSlug: "acme",
      projectId,
      section: "files",
    });
  });

  it("marks navigation active for locale-prefixed project paths", () => {
    const projectId = "proj_1";
    const filesHref = buildProjectPath("acme", projectId, "files");

    expect(
      isNavigationItemActive("/en/org/acme/projects/proj_1/files", filesHref, {
        organizationSlug: "acme",
        projectId,
      }),
    ).toBe(true);
  });

  it("keeps project overview active state exact for encoded external project ids", () => {
    const projectId = "ext:crowdin:902807";
    const overviewHref = buildProjectPath("hyperlocalise", projectId);
    const filesPath = buildProjectPath("hyperlocalise", projectId, "files");

    expect(
      isNavigationItemActive(filesPath, overviewHref, {
        organizationSlug: "hyperlocalise",
        projectId,
      }),
    ).toBe(false);
    expect(
      isNavigationItemActive(overviewHref, overviewHref, {
        organizationSlug: "hyperlocalise",
        projectId,
      }),
    ).toBe(true);
  });

  it("marks only the matching project subpage active", () => {
    const projectId = "proj_1";
    const filesHref = buildProjectPath("acme", projectId, "files");
    const jobsHref = buildProjectPath("acme", projectId, "jobs");

    expect(
      isNavigationItemActive(filesHref, filesHref, {
        organizationSlug: "acme",
        projectId,
      }),
    ).toBe(true);
    expect(
      isNavigationItemActive(filesHref, jobsHref, {
        organizationSlug: "acme",
        projectId,
      }),
    ).toBe(false);
  });
});

describe("workspace rail navigation", () => {
  it("keeps Projects and Domains active inside a project or domain", () => {
    expect(isNavigationItemActive("/org/acme/projects", "/org/acme/projects")).toBe(true);
    expect(isNavigationItemActive("/en/org/acme/projects/proj_1/files", "/org/acme/projects")).toBe(
      true,
    );
    expect(isNavigationItemActive("/org/acme/domains/dom_1/keywords", "/org/acme/domains")).toBe(
      true,
    );
    expect(isNavigationItemActive("/org/acme/project-templates", "/org/acme/projects")).toBe(false);
  });
});

describe("workspace people navigation", () => {
  it("marks teams active for team detail routes", () => {
    const teamsHref = "/org/acme/teams";

    expect(isNavigationItemActive("/org/acme/teams", teamsHref)).toBe(true);
    expect(isNavigationItemActive("/org/acme/teams/team_1", teamsHref)).toBe(true);
    expect(isNavigationItemActive("/org/acme/members", teamsHref)).toBe(false);
  });

  it("marks members active only on members routes", () => {
    const membersHref = "/org/acme/members";

    expect(isNavigationItemActive("/org/acme/members", membersHref)).toBe(true);
    expect(isNavigationItemActive("/en/org/acme/members", membersHref)).toBe(true);
    expect(isNavigationItemActive("/org/acme/members/permissions", membersHref)).toBe(true);
    expect(isNavigationItemActive("/org/acme/teams", membersHref)).toBe(false);
    expect(isNavigationItemActive("/org/acme/teams/team_1", membersHref)).toBe(false);
  });

  it("does not mark settings active on members routes", () => {
    const settingsHref = "/org/acme/settings";

    expect(isNavigationItemActive("/org/acme/members", settingsHref)).toBe(false);
    expect(isNavigationItemActive("/org/acme/settings/account", settingsHref)).toBe(true);
  });

  it("handles missing pathnames safely", () => {
    expect(stripAppLocalePrefix(null)).toBe("/");
    expect(stripAppLocalePrefix(undefined)).toBe("/");
    expect(isNavigationItemActive(null, "/org/acme/teams")).toBe(false);
    expect(isNavigationItemActive(undefined, "/org/acme/teams")).toBe(false);
    expect(isNavigationItemActive("", "/org/acme/teams")).toBe(false);
  });
});

describe("path builders", () => {
  it("builds organization paths", () => {
    expect(buildOrganizationPath("acme", "inbox")).toBe("/org/acme/inbox");
  });

  it("builds project paths with and without a section", () => {
    expect(buildProjectPath("acme", "proj_1")).toBe("/org/acme/projects/proj_1");
    expect(buildProjectPath("acme", "proj_1", "files")).toBe("/org/acme/projects/proj_1/files");
  });

  it("builds Hyperlab paths with and without a section", () => {
    expect(buildHyperlabPath("acme")).toBe("/org/acme/hyperlab");
    expect(buildHyperlabPath("acme", "experiments")).toBe("/org/acme/hyperlab/experiments");
  });

  it("builds workspace and project automations paths", () => {
    expect(buildAutomationsPath("acme")).toBe("/org/acme/automations");
    expect(buildAutomationsPath("acme", { section: "new" })).toBe("/org/acme/automations/new");
    expect(buildAutomationsPath("acme", { automationId: "auto_1" })).toBe(
      "/org/acme/automations/auto_1",
    );
    expect(buildAutomationsPath("acme", { projectId: "proj_1" })).toBe(
      "/org/acme/projects/proj_1/automations",
    );
    expect(buildAutomationsPath("acme", { projectId: "proj_1", section: "new" })).toBe(
      "/org/acme/projects/proj_1/automations/new",
    );
    expect(
      buildAutomationsPath("acme", { projectId: "ext:crowdin:1", automationId: "auto_1" }),
    ).toBe("/org/acme/projects/ext%3Acrowdin%3A1/automations/auto_1");
  });

  it("encodes reserved characters in the project id segment", () => {
    expect(buildProjectPath("acme", "ext:crowdin:1", "jobs")).toBe(
      "/org/acme/projects/ext%3Acrowdin%3A1/jobs",
    );
  });

  it("builds global navigation groups scoped to the organization", () => {
    const groups = buildGlobalNavigationGroups("acme", intl);
    const items = groups.flatMap((group) => group.items);
    const byLabel = new Map(items.map((item) => [item.label, item]));

    expect(byLabel.get("New Request")?.href).toBe("/org/acme/inbox/new");
    expect(byLabel.get("New Request")?.exact).toBe(true);
    expect(byLabel.get("Overview")?.href).toBe("/org/acme/dashboard");
    expect(byLabel.get("Projects")?.href).toBe("/org/acme/projects");
    expect(byLabel.get("Inbox")?.href).toBe("/org/acme/inbox");
    expect(byLabel.get("My Jobs")?.href).toBe("/org/acme/my-work");
    expect(byLabel.get("Queries")?.href).toBe("/org/acme/issues");
    expect(byLabel.get("Reports")?.href).toBe("/org/acme/reports");
    expect(byLabel.get("Reports")?.featureFlagKey).toBeUndefined();
    expect(byLabel.get("Glossaries")?.href).toBe("/org/acme/glossaries");
    expect(byLabel.get("Translation Memories")?.href).toBe("/org/acme/translation-memories");
    expect(byLabel.get("Dictionaries")?.href).toBe("/org/acme/dictionaries");
    expect(byLabel.get("Guideline")?.href).toBe("/org/acme/knowledge");
    expect(byLabel.get("Guideline")?.featureFlagKey).toBe(WORKSPACE_KNOWLEDGE_FLAG);
    expect(byLabel.get("QA")?.href).toBe("/org/acme/qa");
    expect(byLabel.get("Automations")?.href).toBe("/org/acme/automations");
    expect(byLabel.get("Automations")?.featureFlagKey).toBe(WORKSPACE_AUTOMATIONS_FLAG);
    expect(byLabel.get("Settings")?.href).toBe("/org/acme/settings");

    expect(groups.map((group) => group.label)).toEqual([
      undefined,
      "Workspace",
      "Content Intelligence",
      undefined,
    ]);
    expect(groups[0]?.items.map((item) => item.label)).toEqual([
      "New Request",
      "Overview",
      "Projects",
    ]);
    expect(groups[1]?.items.map((item) => item.label)).toEqual([
      "Inbox",
      "My Jobs",
      "Queries",
      "Reports",
      "QA",
      "UX audit",
      "Automations",
    ]);
    expect(groups[2]?.items.map((item) => item.label)).toEqual([
      "Glossaries",
      "Translation Memories",
      "Dictionaries",
      "Guideline",
    ]);
    expect(groups[3]?.items.map((item) => item.label)).toEqual(["Settings"]);
  });

  it("builds project navigation items scoped to the project", () => {
    const items = buildProjectNavigationItems("acme", "proj_1", intl);

    expect(items.map((item) => [item.label, item.href])).toEqual([
      ["Overview", "/org/acme/projects/proj_1"],
      ["Files", "/org/acme/projects/proj_1/files"],
      ["Sync", "/org/acme/projects/proj_1/sync"],
      ["Content Editor", "/org/acme/projects/proj_1/strings"],
      ["Branches", "/org/acme/projects/proj_1/branches"],
      ["Releases", "/org/acme/projects/proj_1/releases"],
      ["Automations", "/org/acme/projects/proj_1/automations"],
      ["QA", "/org/acme/projects/proj_1/qa"],
      ["Screenshots", "/org/acme/projects/proj_1/screenshots"],
      ["Guideline", "/org/acme/projects/proj_1/knowledge"],
      ["Jobs", "/org/acme/projects/proj_1/jobs"],
      ["Queries", "/org/acme/projects/proj_1/issue-sheet"],
      ["Reports", "/org/acme/projects/proj_1/reports"],
      ["Settings", "/org/acme/projects/proj_1/settings"],
    ]);
    expect(items.find((item) => item.label === "Queries")?.featureFlagKey).toBe(
      WORKSPACE_QUERIES_BOARD_FLAG,
    );
    expect(items.find((item) => item.label === "Reports")?.featureFlagKey).toBeUndefined();
    expect(items.find((item) => item.label === "Automations")?.featureFlagKey).toBe(
      WORKSPACE_AUTOMATIONS_FLAG,
    );
  });

  it("builds project navigation groups scoped to the project", () => {
    const groups = buildProjectNavigationGroups("acme", "proj_1", intl);

    expect(groups.map((group) => [group.label, group.collapsible])).toEqual([
      [undefined, undefined],
      ["Content Studio", false],
      ["Delivery", undefined],
      ["Review", undefined],
      ["Management", undefined],
      [undefined, undefined],
    ]);
    expect(groups.map((group) => group.items.map((item) => item.label))).toEqual([
      ["Overview"],
      ["Files", "Sync", "Content Editor"],
      ["Branches", "Releases", "Automations"],
      ["QA", "Screenshots", "Guideline"],
      ["Jobs", "Queries", "Reports"],
      ["Settings"],
    ]);
  });

  it("keeps native-only items out of external TMS project groups", () => {
    const groups = buildProjectNavigationGroups("acme", "ext:crowdin:1", intl);

    expect(groups.map((group) => [group.label, group.items.map((item) => item.label)])).toEqual([
      [undefined, ["Overview"]],
      ["Content Studio", ["Files", "Content Editor"]],
      ["Delivery", ["Automations"]],
      ["Review", ["Guideline"]],
      ["Management", ["Jobs", "Queries"]],
      [undefined, ["Settings"]],
    ]);
  });

  it("keeps Releases out of external TMS project navigation", () => {
    const labels = buildProjectNavigationItems("acme", "ext:crowdin:1", intl).map(
      (item) => item.label,
    );

    expect(labels).not.toContain("Releases");
  });

  it("builds domain navigation items scoped to the linked domain", () => {
    const items = buildDomainNavigationItems("acme", "ld_1", intl);

    expect(items.map((item) => [item.label, item.href])).toEqual([
      ["Overview", "/org/acme/domains/ld_1"],
      ["Keyword research", "/org/acme/domains/ld_1/keywords"],
      ["Rank tracking", "/org/acme/domains/ld_1/ranks"],
      ["AI visibility", "/org/acme/domains/ld_1/brand"],
      ["Prompt explorer", "/org/acme/domains/ld_1/prompts"],
      ["Search Console", "/org/acme/domains/ld_1/search-console"],
      ["Localisation audit", "/org/acme/domains/ld_1/audit"],
    ]);
    // These get their data from DataForSEO. The rest of Domains is on for every workspace.
    expect(items.filter((item) => item.featureFlagKey).map((item) => item.label)).toEqual([
      "Overview",
      "Keyword research",
      "Rank tracking",
    ]);
  });

  it("builds Hyperlab navigation items scoped to the organization", () => {
    const items = buildHyperlabNavigationItems("acme", intl);

    expect(items.map((item) => [item.label, item.href, item.exact ?? false])).toEqual([
      ["Home", "/org/acme/hyperlab", true],
      ["Experiments", "/org/acme/hyperlab/experiments", false],
      ["Audiences", "/org/acme/hyperlab/audiences", false],
      ["Flags", "/org/acme/hyperlab/flags", false],
      ["API keys", "/org/acme/hyperlab/keys", false],
    ]);
  });
});

describe("stripAppLocalePrefix", () => {
  it("removes a supported locale prefix", () => {
    expect(stripAppLocalePrefix("/en/org/acme/inbox")).toBe("/org/acme/inbox");
  });

  it("collapses a locale-only path to root", () => {
    expect(stripAppLocalePrefix("/en")).toBe("/");
    expect(stripAppLocalePrefix("/en/")).toBe("/");
  });

  it("strips trailing slashes after removing the locale", () => {
    expect(stripAppLocalePrefix("/en/org/acme/inbox/")).toBe("/org/acme/inbox");
  });

  it("leaves paths without a locale prefix untouched", () => {
    expect(stripAppLocalePrefix("/org/acme/inbox")).toBe("/org/acme/inbox");
    expect(stripAppLocalePrefix("/fr/org/acme/inbox")).toBe("/fr/org/acme/inbox");
  });

  it("removes newly supported locale prefixes", () => {
    expect(stripAppLocalePrefix("/fr-FR/org/acme/inbox")).toBe("/org/acme/inbox");
    expect(stripAppLocalePrefix("/zh-CN/blog")).toBe("/blog");
  });
});

describe("parseProjectRoute", () => {
  it("returns null for empty and non-project routes", () => {
    expect(parseProjectRoute(null)).toBeNull();
    expect(parseProjectRoute("")).toBeNull();
    expect(parseProjectRoute("/org/acme/inbox")).toBeNull();
    expect(parseProjectRoute("/org/acme/projects")).toBeNull();
  });

  it("returns a null section for the project overview route", () => {
    expect(parseProjectRoute("/org/acme/projects/proj_1")).toEqual({
      organizationSlug: "acme",
      projectId: "proj_1",
      section: null,
    });
  });

  it("only reports the first section segment for nested routes", () => {
    expect(parseProjectRoute("/org/acme/projects/proj_1/jobs/job_1/strings")).toEqual({
      organizationSlug: "acme",
      projectId: "proj_1",
      section: "jobs",
    });
  });
});

describe("parseTeamRoute", () => {
  it("returns null for empty and non-team routes", () => {
    expect(parseTeamRoute(null)).toBeNull();
    expect(parseTeamRoute("/org/acme/settings/teams")).toBeNull();
    expect(parseTeamRoute("/org/acme/projects/proj_1")).toBeNull();
  });

  it("parses team detail routes", () => {
    expect(parseTeamRoute("/org/acme/settings/teams/team_1")).toEqual({
      organizationSlug: "acme",
      teamId: "team_1",
    });
    expect(parseTeamRoute("/en/org/acme/settings/teams/team_1")).toEqual({
      organizationSlug: "acme",
      teamId: "team_1",
    });
  });
});

describe("parseDomainRoute", () => {
  it("returns null for empty and non-domain routes", () => {
    expect(parseDomainRoute(null)).toBeNull();
    expect(parseDomainRoute("/org/acme/domains")).toBeNull();
    expect(parseDomainRoute("/org/acme/projects/proj_1")).toBeNull();
  });

  it("parses domain detail routes", () => {
    expect(parseDomainRoute("/org/acme/domains/ld_1")).toEqual({
      organizationSlug: "acme",
      linkedDomainId: "ld_1",
    });
    expect(parseDomainRoute("/en/org/acme/domains/ld_1")).toEqual({
      organizationSlug: "acme",
      linkedDomainId: "ld_1",
    });
    expect(parseDomainRoute("/org/acme/domains/hyperlocalise-com/keywords")).toEqual({
      organizationSlug: "acme",
      linkedDomainId: "hyperlocalise-com",
      surface: "keywords",
    });
    expect(parseDomainRoute("/org/acme/domains/ld_1/unknown")).toEqual({
      organizationSlug: "acme",
      linkedDomainId: "ld_1",
    });
  });
});

describe("parseHyperlabRoute", () => {
  it("returns null for empty and non-hyperlab routes", () => {
    expect(parseHyperlabRoute(null)).toBeNull();
    expect(parseHyperlabRoute("")).toBeNull();
    expect(parseHyperlabRoute("/org/acme/inbox")).toBeNull();
    expect(parseHyperlabRoute("/org/acme/projects/proj_1")).toBeNull();
  });

  it("returns a null section for the Hyperlab home route", () => {
    expect(parseHyperlabRoute("/org/acme/hyperlab")).toEqual({
      organizationSlug: "acme",
      section: null,
    });
    expect(parseHyperlabRoute("/en/org/acme/hyperlab")).toEqual({
      organizationSlug: "acme",
      section: null,
    });
  });

  it("only reports the first section segment for nested routes", () => {
    expect(parseHyperlabRoute("/org/acme/hyperlab/experiments")).toEqual({
      organizationSlug: "acme",
      section: "experiments",
    });
    expect(parseHyperlabRoute("/org/acme/hyperlab/experiments/exp_1")).toEqual({
      organizationSlug: "acme",
      section: "experiments",
    });
    expect(parseHyperlabRoute("/org/acme/hyperlab/flags/flag_1")).toEqual({
      organizationSlug: "acme",
      section: "flags",
    });
  });
});

describe("buildTeamPath", () => {
  it("encodes team ids in the path", () => {
    expect(buildTeamPath("acme", "team_1")).toBe("/org/acme/settings/teams/team_1");
  });
});

describe("buildDomainPath", () => {
  it("encodes linked domain ids in the path", () => {
    expect(buildDomainPath("acme", "ld_1")).toBe("/org/acme/domains/ld_1");
    expect(buildDomainPath("acme", "ld_1", "overview")).toBe("/org/acme/domains/ld_1");
    expect(buildDomainPath("acme", "ld_1", "prompts")).toBe("/org/acme/domains/ld_1/prompts");
    expect(buildDomainPath("acme", "ld_1", "search-console")).toBe(
      "/org/acme/domains/ld_1/search-console",
    );
  });
});

describe("buildProjectNavigationItems", () => {
  it("includes a Content Editor item for native projects", () => {
    const items = buildProjectNavigationItems("acme", "proj_1", intl);
    const contentEditorItem = items.find((item) => item.label === "Content Editor");
    expect(contentEditorItem?.href).toBe("/org/acme/projects/proj_1/strings");
    expect(contentEditorItem?.featureFlagKey).toBe(RELEASE_CAT_ALL_FILES_FLAG);
    expect(contentEditorItem?.icon).toBe(NotePencilIcon);
  });

  it("shows the Content Editor for Crowdin projects", () => {
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId: "902807",
    });
    const items = buildProjectNavigationItems("acme", projectId, intl);
    expect(items.find((item) => item.label === "Content Editor")?.href).toBe(
      `/org/acme/projects/${encodeURIComponent(projectId)}/strings`,
    );
  });

  it("hides the Content Editor for unsupported TMS providers", () => {
    const projectId = encodeProviderProjectId({
      providerKind: "phrase",
      externalProjectId: "42",
    });
    const items = buildProjectNavigationItems("acme", projectId, intl);
    expect(items.find((item) => item.label === "Content Editor")).toBeUndefined();
  });

  it("includes Branches for native projects and hides it for provider projects", () => {
    const items = buildProjectNavigationItems("acme", "proj_1", intl);
    expect(items.find((item) => item.label === "Branches")?.href).toBe(
      "/org/acme/projects/proj_1/branches",
    );

    const providerId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId: "902807",
    });
    const providerItems = buildProjectNavigationItems("acme", providerId, intl);
    expect(providerItems.find((item) => item.label === "Branches")).toBeUndefined();
  });

  it("hides QA for provider projects", () => {
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId: "902807",
    });
    const items = buildProjectNavigationItems("acme", projectId, intl);
    expect(items.find((item) => item.label === "QA")).toBeUndefined();
  });

  it("hides Reports for provider projects, which Reports does not record", () => {
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId: "902807",
    });
    const items = buildProjectNavigationItems("acme", projectId, intl);
    expect(items.find((item) => item.label === "Reports")).toBeUndefined();
  });

  it("includes a workspace Automations item gated by the workspace automations flag", () => {
    const groups = buildGlobalNavigationGroups("acme", intl);
    const automationsItem = groups
      .flatMap((group) => group.items)
      .find((item) => item.label === "Automations");

    expect(automationsItem?.href).toBe("/org/acme/automations");
    expect(automationsItem?.featureFlagKey).toBe(WORKSPACE_AUTOMATIONS_FLAG);
  });

  it("includes a project Guideline item gated by the workspace knowledge flag", () => {
    const items = buildProjectNavigationItems("acme", "proj_1", intl);
    const guidelineItem = items.find((item) => item.label === "Guideline");
    expect(guidelineItem?.href).toBe("/org/acme/projects/proj_1/knowledge");
    expect(guidelineItem?.featureFlagKey).toBe(WORKSPACE_KNOWLEDGE_FLAG);
  });

  it("leaves the Guideline items out for people who do not manage guidelines", () => {
    const audience = { showGuideline: false };
    for (const groups of [
      buildGlobalNavigationGroups("acme", intl, audience),
      buildProjectNavigationGroups("acme", "proj_1", intl, audience),
    ]) {
      const labels = groups.flatMap((group) => group.items).map((item) => item.label);
      expect(labels).toContain("Overview");
      expect(labels).not.toContain("Guideline");
    }
    // Guideline is the only Review page of a project in another TMS, so the group goes too.
    expect(
      buildProjectNavigationGroups("acme", "ext:crowdin:1", intl, audience).map(
        (group) => group.label,
      ),
    ).not.toContain("Review");
  });

  it("includes an Automations item gated by the workspace automations flag", () => {
    const items = buildProjectNavigationItems("acme", "proj_1", intl);
    const automationsItem = items.find((item) => item.label === "Automations");
    expect(automationsItem?.href).toBe("/org/acme/projects/proj_1/automations");
    expect(automationsItem?.featureFlagKey).toBe(WORKSPACE_AUTOMATIONS_FLAG);
  });

  it("does not include a Video Editor item", () => {
    const items = buildProjectNavigationItems("acme", "proj_1", intl);
    expect(items.some((item) => item.label === "Video Editor")).toBe(false);
  });
});

describe("isNavigationItemActive", () => {
  it("matches exactly when the exact option is set", () => {
    expect(isNavigationItemActive("/org/acme/inbox", "/org/acme/inbox", { exact: true })).toBe(
      true,
    );
    expect(
      isNavigationItemActive("/org/acme/inbox/thread_1", "/org/acme/inbox", { exact: true }),
    ).toBe(false);
  });

  it("matches nested subpaths for non-exact items", () => {
    expect(isNavigationItemActive("/org/acme/inbox/thread_1", "/org/acme/inbox")).toBe(true);
  });

  it("keeps Inbox inactive on the dedicated New Request compose route", () => {
    expect(isNavigationItemActive("/org/acme/inbox/new", "/org/acme/inbox")).toBe(false);
    expect(isNavigationItemActive("/en/org/acme/inbox/new", "/org/acme/inbox")).toBe(false);
    expect(
      isNavigationItemActive("/org/acme/inbox/new", "/org/acme/inbox/new", { exact: true }),
    ).toBe(true);
  });

  it("ignores the hash fragment on the item href", () => {
    expect(isNavigationItemActive("/org/acme/settings", "/org/acme/settings#profile")).toBe(true);
  });

  it("keeps domain overview active state exact", () => {
    const overviewHref = buildDomainPath("acme", "ld_1");
    const keywordsHref = buildDomainPath("acme", "ld_1", "keywords");

    expect(
      isNavigationItemActive(keywordsHref, overviewHref, {
        organizationSlug: "acme",
        linkedDomainId: "ld_1",
      }),
    ).toBe(false);
    expect(
      isNavigationItemActive(overviewHref, overviewHref, {
        organizationSlug: "acme",
        linkedDomainId: "ld_1",
      }),
    ).toBe(true);
    expect(
      isNavigationItemActive(keywordsHref, keywordsHref, {
        organizationSlug: "acme",
        linkedDomainId: "ld_1",
      }),
    ).toBe(true);
  });

  it("ignores query strings when matching navigation hrefs", () => {
    expect(
      isNavigationItemActive(
        "/org/acme/domains/ld_1/keywords",
        "/org/acme/domains/ld_1/keywords?locale=france-fr",
      ),
    ).toBe(true);
  });

  it("treats my-work and my-jobs as the same destination", () => {
    const myWorkHref = "/org/acme/my-work";

    expect(isNavigationItemActive("/org/acme/my-work", myWorkHref)).toBe(true);
    expect(isNavigationItemActive("/org/acme/my-jobs", myWorkHref)).toBe(true);
    expect(isNavigationItemActive("/org/acme/my-jobs/job_1", myWorkHref)).toBe(true);
    expect(isNavigationItemActive("/en/org/acme/my-jobs", myWorkHref)).toBe(true);
    expect(isNavigationItemActive("/org/acme/inbox", myWorkHref)).toBe(false);
  });

  it("keeps Hyperlab home exact and nested sections distinct", () => {
    const homeHref = buildHyperlabPath("acme");
    const experimentsHref = buildHyperlabPath("acme", "experiments");
    const flagsHref = buildHyperlabPath("acme", "flags");

    expect(isNavigationItemActive(homeHref, homeHref, { exact: true })).toBe(true);
    expect(
      isNavigationItemActive("/org/acme/hyperlab/experiments", homeHref, { exact: true }),
    ).toBe(false);
    expect(isNavigationItemActive("/org/acme/hyperlab/experiments/exp_1", experimentsHref)).toBe(
      true,
    );
    expect(isNavigationItemActive("/org/acme/hyperlab/experiments", flagsHref)).toBe(false);
  });
});

describe("isInboxNewRequestPath", () => {
  it("matches locale-prefixed and bare inbox compose paths", () => {
    expect(isInboxNewRequestPath("/org/acme/inbox/new")).toBe(true);
    expect(isInboxNewRequestPath("/en/org/acme/inbox/new")).toBe(true);
    expect(isInboxNewRequestPath("/org/acme/inbox")).toBe(false);
    expect(isInboxNewRequestPath("/org/acme/inbox/thread_1")).toBe(false);
  });
});

describe("isOrganizationSettingsPath", () => {
  it("matches org settings routes, including locale prefixes", () => {
    expect(isOrganizationSettingsPath("/org/acme/settings")).toBe(true);
    expect(isOrganizationSettingsPath("/org/acme/settings/billing")).toBe(true);
    expect(isOrganizationSettingsPath("/en/org/acme/settings/account")).toBe(true);
  });

  it("does not match project settings or other org routes", () => {
    expect(isOrganizationSettingsPath("/org/acme/projects/proj_1/settings")).toBe(false);
    expect(isOrganizationSettingsPath("/org/acme/members")).toBe(false);
    expect(isOrganizationSettingsPath(null)).toBe(false);
  });
});

describe("parseContentEditorRoute", () => {
  it.each([
    "/org/acme/projects/proj_1/strings",
    "/en/org/acme/projects/ext%3Acrowdin%3A123/strings/",
    "/org/acme/projects/proj_1/files/content-editor",
    "/org/acme/projects/proj_1/jobs/job_1/strings",
  ])("recognizes editor workspace %s", (pathname) => {
    expect(parseContentEditorRoute(pathname)).not.toBeNull();
  });

  it.each([
    null,
    "/org/acme/projects/proj_1/files",
    "/org/acme/projects/proj_1/jobs/job_1",
    "/org/acme/projects/strings/settings",
    "/org/acme/projects/proj_1/strings-extra",
  ])("does not treat %s as an editor", (pathname) => {
    expect(parseContentEditorRoute(pathname)).toBeNull();
  });
});

describe("isExternalTmsRoute", () => {
  it("recognizes direct links to live TMS resources only", () => {
    expect(isExternalTmsRoute("/org/acme/projects/ext%3Acrowdin%3A123/jobs")).toBe(true);
    expect(isExternalTmsRoute("/org/acme/glossaries/phrase:glossary:123")).toBe(true);
    expect(isExternalTmsRoute("/org/acme/translation-memories/lokalise:tm:123")).toBe(true);
    expect(isExternalTmsRoute("/org/acme/projects/native-id/files")).toBe(false);
    expect(isExternalTmsRoute("/org/acme/integrations")).toBe(false);
  });
});
