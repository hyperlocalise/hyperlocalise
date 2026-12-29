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

import { ProjectsIcon, SyncIcon } from "@/components/ui/app-icons";
import { getIntlShape } from "@/lib/app-i18n/intl";

import { getAppShellBreadcrumbs as getPath, getAppShellTitle } from "./app-shell-title";

const intl = getIntlShape("en") as IntlShape;

/** The path without its icons, which have a test of their own. */
function getAppShellBreadcrumbs(...args: Parameters<typeof getPath>) {
  return getPath(...args).map(({ icon: _icon, ...crumb }) => crumb);
}

function pathNames(pathname: string) {
  return getPath(pathname, intl).map(({ label, href }) => (href ? `[${label}]` : label));
}

describe("getAppShellTitle", () => {
  it.each([
    ["/org/acme/dashboard", "Overview"],
    ["/org/acme/inbox", "Inbox"],
    ["/org/acme/issues", "Queries"],
    ["/org/acme/issues/WEB-1", "Queries"],
    ["/org/acme/inbox/new", "New Request"],
    ["/org/acme/projects", "Projects"],
    ["/org/acme/projects/proj_1", "proj_1"],
    ["/org/acme/projects/proj_1/files", "Files"],
    ["/org/acme/projects/proj_1/jobs", "Jobs"],
    ["/org/acme/projects/proj_1/automations", "Automations"],
    ["/org/acme/projects/proj_1/knowledge", "Guideline"],
    ["/org/acme/projects/proj_1/issue-sheet", "Queries"],
    ["/org/acme/projects/proj_1/strings", "Content Editor"],
    ["/org/acme/projects/proj_1/agent-runs", "Agent Runs"],
    ["/org/acme/projects/proj_1/activity", "Activity"],
    ["/org/acme/projects/proj_1/context", "Context"],
    ["/org/acme/projects/proj_1/locales", "Languages"],
    ["/org/acme/projects/proj_1/qa", "QA"],
    ["/org/acme/projects/proj_1/reports", "Reports"],
    ["/org/acme/projects/proj_1/reviews", "Reviews"],
    ["/org/acme/projects/proj_1/settings", "Settings"],
    ["/org/acme/my-work", "My Jobs"],
    ["/org/acme/my-jobs", "My Jobs"],
    ["/org/acme/knowledge", "Guideline"],
    ["/org/acme/automations", "Automations"],
    ["/org/acme/reports", "Reports"],
    ["/org/acme/ai-engine", "AI Engine"],
    ["/org/acme/domains", "Domains"],
    ["/org/acme/domains/ld_1", "ld_1"],
    ["/org/acme/domains/hyperlocalise-com/keywords", "Keywords"],
    ["/org/acme/glossaries", "Glossaries"],
    ["/org/acme/glossaries/glos_1", "glos_1"],
    ["/org/acme/evals", "Evals"],
    ["/org/acme/ux-audit", "UX audit"],
    ["/org/acme/hyperlab", "Hyperlab"],
    ["/org/acme/hyperlab/experiments", "Experiments"],
    ["/org/acme/hyperlab/audiences", "Audiences"],
    ["/org/acme/hyperlab/flags", "Flags"],
    ["/org/acme/hyperlab/keys", "API keys"],
    ["/org/acme/translation-memories", "Translation Memories"],
    ["/org/acme/translation-memories/tm_1", "tm_1"],
    ["/org/acme/dictionaries", "Dictionaries"],
    ["/org/acme/integrations", "Integrations"],
    ["/org/acme/settings/teams", "Teams"],
    ["/org/acme/settings/teams/team_1", "team_1"],
    ["/org/acme/settings/members/permissions", "Role permissions"],
    ["/org/acme/settings", "Settings"],
    ["/org/acme/settings/members", "Members"],
    ["/org/acme/settings/integrations", "Integrations"],
    ["/org/acme/settings/ai-engine", "AI Engine"],
    ["/org/acme/settings/domains", "Domains"],
    ["/org/acme/settings/hyperlab", "Hyperlab"],
    ["/org/acme/settings/account", "Account"],
    ["/org/acme/settings/preferences", "Preferences"],
    ["/org/acme/settings/billing", "Billing"],
    ["/org/acme/settings/api-keys", "API keys"],
    ["/org/acme/settings/activity-logs", "Activity logs"],
    ["/org/acme/settings/linked-domains", "Domains"],
  ])("returns the route title for %s", (pathname, title) => {
    expect(getAppShellTitle(pathname, intl)).toBe(title);
  });

  it("falls back to overview for unknown or empty paths", () => {
    expect(getAppShellTitle(null, intl)).toBe("Overview");
    expect(getAppShellTitle("", intl)).toBe("Overview");
    expect(getAppShellTitle("/org/acme/unknown", intl)).toBe("Overview");
  });

  it("falls back to overview when the org slug is missing", () => {
    expect(getAppShellTitle("/org", intl)).toBe("Overview");
    expect(getAppShellTitle("/org/", intl)).toBe("Overview");
    expect(getAppShellTitle("/dashboard", intl)).toBe("Overview");
  });

  it("resolves the title from locale-prefixed paths", () => {
    expect(getAppShellTitle("/en/org/acme/inbox", intl)).toBe("Inbox");
    expect(getAppShellTitle("/en/org/acme/settings/billing", intl)).toBe("Billing");
  });

  it("uses the project id as the title for unknown project sections", () => {
    expect(getAppShellTitle("/org/acme/projects/proj_1/unknown-section", intl)).toBe("proj_1");
  });
});

describe("getAppShellBreadcrumbs", () => {
  it("returns a single crumb for top-level routes", () => {
    expect(getAppShellBreadcrumbs("/org/acme/inbox", intl)).toEqual([{ label: "Inbox" }]);
  });

  it("returns New Request breadcrumbs for the inbox compose page", () => {
    expect(getAppShellBreadcrumbs("/org/acme/inbox/new", intl)).toEqual([
      { label: "Inbox", href: "/org/acme/inbox" },
      { label: "New Request" },
    ]);
    expect(getAppShellBreadcrumbs("/en/org/acme/inbox/new", intl)).toEqual([
      { label: "Inbox", href: "/org/acme/inbox" },
      { label: "New Request" },
    ]);
  });

  it("returns settings breadcrumbs for settings subpages", () => {
    expect(getAppShellBreadcrumbs("/org/acme/settings/account", intl)).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "Account" },
    ]);
    expect(getAppShellBreadcrumbs("/org/acme/settings/api-keys", intl)).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "API keys" },
    ]);
    expect(getAppShellBreadcrumbs("/org/acme/settings/activity-logs", intl)).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "Activity logs" },
    ]);
  });

  it("returns glossary breadcrumbs for glossary detail and subpages", () => {
    expect(getAppShellBreadcrumbs("/org/acme/glossaries", intl)).toEqual([{ label: "Glossaries" }]);
    expect(getAppShellBreadcrumbs("/org/acme/glossaries/glos_1", intl)).toEqual([
      { label: "Glossaries", href: "/org/acme/glossaries" },
      { label: "glos_1" },
    ]);
    expect(
      getAppShellBreadcrumbs("/org/acme/glossaries/glos_1", intl, {
        glossaryName: "Product terms",
      }),
    ).toEqual([{ label: "Glossaries", href: "/org/acme/glossaries" }, { label: "Product terms" }]);
    expect(getAppShellBreadcrumbs("/org/acme/glossaries/glos_1/history", intl)).toEqual([
      { label: "Glossaries", href: "/org/acme/glossaries" },
      { label: "glos_1", href: "/org/acme/glossaries/glos_1" },
      { label: "Glossary history" },
    ]);
    expect(
      getAppShellBreadcrumbs("/org/acme/glossaries/glos_1/imports/run_1", intl, {
        glossaryName: "Product terms",
      }),
    ).toEqual([
      { label: "Glossaries", href: "/org/acme/glossaries" },
      { label: "Product terms", href: "/org/acme/glossaries/glos_1" },
      { label: "Import/export history", href: "/org/acme/glossaries/glos_1/imports" },
      { label: "Interchange report" },
    ]);
  });

  it("returns guideline breadcrumbs for detail and upload pages", () => {
    expect(getAppShellBreadcrumbs("/org/acme/knowledge", intl)).toEqual([{ label: "Guideline" }]);
    expect(getAppShellBreadcrumbs("/org/acme/knowledge/upload", intl)).toEqual([
      { label: "Guideline", href: "/org/acme/knowledge" },
      { label: "Upload guideline" },
    ]);
    expect(getAppShellBreadcrumbs("/org/acme/knowledge/doc_1", intl)).toEqual([
      { label: "Guideline", href: "/org/acme/knowledge" },
      { label: "doc_1" },
    ]);
    expect(
      getAppShellBreadcrumbs("/org/acme/knowledge/doc_1", intl, {
        guidelineDocumentTitle: "Brand voice",
      }),
    ).toEqual([{ label: "Guideline", href: "/org/acme/knowledge" }, { label: "Brand voice" }]);
    expect(
      getAppShellBreadcrumbs("/org/acme/knowledge/doc_1", intl, {
        guidelineDocumentTitleLoading: true,
      }),
    ).toEqual([
      { label: "Guideline", href: "/org/acme/knowledge" },
      { label: "", isLoading: true },
    ]);
    expect(getAppShellBreadcrumbs("/org/acme/projects/proj_1/knowledge/doc_1", intl)).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "proj_1", href: "/org/acme/projects/proj_1" },
      { label: "Guideline", href: "/org/acme/projects/proj_1/knowledge" },
      { label: "doc_1" },
    ]);
    expect(
      getAppShellBreadcrumbs("/org/acme/projects/proj_1/knowledge/doc_1", intl, {
        projectName: "Checkout",
        guidelineDocumentTitle: "Brand voice",
      }),
    ).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "Checkout", href: "/org/acme/projects/proj_1" },
      { label: "Guideline", href: "/org/acme/projects/proj_1/knowledge" },
      { label: "Brand voice" },
    ]);
  });

  it("returns translation memory breadcrumbs for detail and import report pages", () => {
    expect(getAppShellBreadcrumbs("/org/acme/translation-memories", intl)).toEqual([
      { label: "Translation Memories" },
    ]);
    expect(getAppShellBreadcrumbs("/org/acme/translation-memories/tm_1", intl)).toEqual([
      { label: "Translation Memories", href: "/org/acme/translation-memories" },
      { label: "tm_1" },
    ]);
    expect(
      getAppShellBreadcrumbs("/org/acme/translation-memories/tm_1/imports/attempt_1", intl, {
        translationMemoryName: "Checkout TM",
      }),
    ).toEqual([
      { label: "Translation Memories", href: "/org/acme/translation-memories" },
      { label: "Checkout TM", href: "/org/acme/translation-memories/tm_1" },
      { label: "Import report" },
    ]);
    expect(
      getAppShellBreadcrumbs("/org/acme/translation-memories/tm_1/align", intl, {
        translationMemoryName: "Checkout TM",
      }),
    ).toEqual([
      { label: "Translation Memories", href: "/org/acme/translation-memories" },
      { label: "Checkout TM", href: "/org/acme/translation-memories/tm_1" },
      { label: "Align files" },
    ]);
  });

  it("returns teams breadcrumbs for team detail pages", () => {
    expect(getAppShellBreadcrumbs("/org/acme/settings/teams", intl)).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "Teams" },
    ]);
    expect(getAppShellBreadcrumbs("/org/acme/settings/teams/team_1", intl)).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "Teams", href: "/org/acme/settings/teams" },
      { label: "team_1" },
    ]);
    expect(
      getAppShellBreadcrumbs("/org/acme/settings/teams/team_1", intl, { teamName: "Engineering" }),
    ).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "Teams", href: "/org/acme/settings/teams" },
      { label: "Engineering" },
    ]);
    expect(
      getAppShellBreadcrumbs("/org/acme/settings/teams/team_1", intl, { teamNameLoading: true }),
    ).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "Teams", href: "/org/acme/settings/teams" },
      { label: "", isLoading: true },
    ]);
  });

  it("returns domains breadcrumbs for domain detail pages", () => {
    expect(getAppShellBreadcrumbs("/org/acme/domains", intl)).toEqual([{ label: "Domains" }]);
    expect(getAppShellBreadcrumbs("/org/acme/domains/ld_1", intl)).toEqual([
      { label: "Domains", href: "/org/acme/domains" },
      { label: "ld_1" },
    ]);
    expect(
      getAppShellBreadcrumbs("/org/acme/domains/ld_1", intl, { domainName: "example.com" }),
    ).toEqual([{ label: "Domains", href: "/org/acme/domains" }, { label: "example.com" }]);
    expect(
      getAppShellBreadcrumbs("/org/acme/domains/ld_1", intl, { domainNameLoading: true }),
    ).toEqual([
      { label: "Domains", href: "/org/acme/domains" },
      { label: "", isLoading: true },
    ]);
    expect(
      getAppShellBreadcrumbs("/org/acme/domains/hyperlocalise-com/keywords", intl, {
        domainName: "hyperlocalise.com",
      }),
    ).toEqual([
      { label: "Domains", href: "/org/acme/domains" },
      { label: "hyperlocalise.com", href: "/org/acme/domains/hyperlocalise-com" },
      { label: "Keywords" },
    ]);
    expect(
      getAppShellBreadcrumbs("/org/acme/domains/hyperlocalise-com/search-console", intl, {
        domainName: "hyperlocalise.com",
      }),
    ).toEqual([
      { label: "Domains", href: "/org/acme/domains" },
      { label: "hyperlocalise.com", href: "/org/acme/domains/hyperlocalise-com" },
      { label: "Search Console" },
    ]);
  });

  it("returns members breadcrumbs", () => {
    expect(getAppShellBreadcrumbs("/org/acme/settings/members", intl)).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "Members" },
    ]);
    expect(getAppShellBreadcrumbs("/org/acme/settings/members/permissions", intl)).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "Members", href: "/org/acme/settings/members" },
      { label: "Role permissions" },
    ]);
  });

  it("returns Hyperlab breadcrumbs for Hyperlab sections", () => {
    expect(getAppShellBreadcrumbs("/org/acme/hyperlab", intl)).toEqual([{ label: "Hyperlab" }]);
    expect(getAppShellBreadcrumbs("/en/org/acme/hyperlab", intl)).toEqual([{ label: "Hyperlab" }]);
    expect(getAppShellBreadcrumbs("/org/acme/hyperlab/experiments", intl)).toEqual([
      { label: "Hyperlab", href: "/org/acme/hyperlab" },
      { label: "Experiments" },
    ]);
    expect(getAppShellBreadcrumbs("/org/acme/hyperlab/experiments/exp_1", intl)).toEqual([
      { label: "Hyperlab", href: "/org/acme/hyperlab" },
      { label: "Experiments", href: "/org/acme/hyperlab/experiments" },
    ]);
    expect(getAppShellBreadcrumbs("/org/acme/hyperlab/audiences", intl)).toEqual([
      { label: "Hyperlab", href: "/org/acme/hyperlab" },
      { label: "Audiences" },
    ]);
    expect(getAppShellBreadcrumbs("/org/acme/hyperlab/flags", intl)).toEqual([
      { label: "Hyperlab", href: "/org/acme/hyperlab" },
      { label: "Flags" },
    ]);
    expect(getAppShellBreadcrumbs("/org/acme/hyperlab/keys", intl)).toEqual([
      { label: "Hyperlab", href: "/org/acme/hyperlab" },
      { label: "API keys" },
    ]);
  });

  it("returns project breadcrumbs with the project name", () => {
    expect(
      getAppShellBreadcrumbs("/org/acme/projects/proj_1/files", intl, { projectName: "Checkout" }),
    ).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "Checkout", href: "/org/acme/projects/proj_1" },
      { label: "Files" },
    ]);
  });

  it("falls back to the project id when the project name is unavailable", () => {
    expect(getAppShellBreadcrumbs("/org/acme/projects/proj_1/jobs", intl)).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "proj_1", href: "/org/acme/projects/proj_1" },
      { label: "Jobs" },
    ]);
  });

  it("marks the project crumb as loading while the project name is being fetched", () => {
    expect(
      getAppShellBreadcrumbs("/org/acme/projects/proj_1/jobs", intl, {
        projectNameLoading: true,
      }),
    ).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "", href: "/org/acme/projects/proj_1", isLoading: true },
      { label: "Jobs" },
    ]);
  });

  it("returns issue sheet breadcrumbs for the project issue-sheet section", () => {
    expect(
      getAppShellBreadcrumbs("/org/acme/projects/proj_1/issue-sheet", intl, {
        projectName: "Checkout",
      }),
    ).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "Checkout", href: "/org/acme/projects/proj_1" },
      { label: "Queries" },
    ]);
  });

  it("links Queries when viewing a permanent issue detail URL", () => {
    expect(
      getAppShellBreadcrumbs(
        "/org/acme/projects/proj_1/issue-sheet/11111111-1111-4111-8111-111111111111",
        intl,
        { projectName: "Checkout" },
      ),
    ).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "Checkout", href: "/org/acme/projects/proj_1" },
      { label: "Queries", href: "/org/acme/projects/proj_1/issue-sheet" },
    ]);
  });

  it("links workspace Queries when viewing an organization query detail URL", () => {
    expect(getAppShellBreadcrumbs("/org/acme/issues", intl)).toEqual([{ label: "Queries" }]);
    expect(getAppShellBreadcrumbs("/org/acme/issues/WEB-1", intl)).toEqual([
      { label: "Queries", href: "/org/acme/issues" },
    ]);
    expect(getAppShellBreadcrumbs("/en/org/acme/issues/WEB-1", intl)).toEqual([
      { label: "Queries", href: "/org/acme/issues" },
    ]);
  });

  it("links Automations when viewing a workspace automation detail URL", () => {
    expect(getAppShellBreadcrumbs("/org/acme/automations", intl)).toEqual([
      { label: "Automations" },
    ]);
    expect(getAppShellBreadcrumbs("/org/acme/automations/auto_1", intl)).toEqual([
      { label: "Automations", href: "/org/acme/automations" },
    ]);
    expect(getAppShellBreadcrumbs("/en/org/acme/automations/auto_1", intl)).toEqual([
      { label: "Automations", href: "/org/acme/automations" },
    ]);
  });

  it("returns New automation breadcrumbs for the compose pages", () => {
    expect(getAppShellBreadcrumbs("/org/acme/automations/new", intl)).toEqual([
      { label: "Automations", href: "/org/acme/automations" },
      { label: "New automation" },
    ]);
    expect(
      getAppShellBreadcrumbs("/org/acme/projects/proj_1/automations/new", intl, {
        projectName: "Checkout",
      }),
    ).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "Checkout", href: "/org/acme/projects/proj_1" },
      { label: "Automations", href: "/org/acme/projects/proj_1/automations" },
      { label: "New automation" },
    ]);
  });

  it("links Automations from a workflow's canvas", () => {
    expect(getAppShellBreadcrumbs("/org/acme/automations/visual-workflows/wf_1", intl)).toEqual([
      { label: "Automations", href: "/org/acme/automations" },
    ]);
  });

  it("names the page where a new automation starts", () => {
    expect(getAppShellBreadcrumbs("/org/acme/automations/create", intl)).toEqual([
      { label: "Automations", href: "/org/acme/automations" },
      { label: "New automation" },
    ]);
  });

  it("links Automations when viewing a project automation detail URL", () => {
    expect(
      getAppShellBreadcrumbs("/org/acme/projects/proj_1/automations/auto_1", intl, {
        projectName: "Checkout",
      }),
    ).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "Checkout", href: "/org/acme/projects/proj_1" },
      { label: "Automations", href: "/org/acme/projects/proj_1/automations" },
    ]);
  });

  it("returns project overview breadcrumbs without a section crumb", () => {
    expect(
      getAppShellBreadcrumbs("/org/acme/projects/proj_1", intl, { projectName: "Checkout" }),
    ).toEqual([{ label: "Projects", href: "/org/acme/projects" }, { label: "Checkout" }]);
    expect(getAppShellBreadcrumbs("/org/acme/projects/proj_1", intl)).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "proj_1" },
    ]);
  });

  it("falls back to the dashboard crumb when there is no org route", () => {
    expect(getAppShellBreadcrumbs(null, intl)).toEqual([{ label: "Overview" }]);
    expect(getAppShellBreadcrumbs("", intl)).toEqual([{ label: "Overview" }]);
    expect(getAppShellBreadcrumbs("/org", intl)).toEqual([{ label: "Overview" }]);
    expect(getAppShellBreadcrumbs("/dashboard", intl)).toEqual([{ label: "Overview" }]);
  });

  it("resolves breadcrumbs from locale-prefixed paths", () => {
    expect(getAppShellBreadcrumbs("/en/org/acme/settings/account", intl)).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "Account" },
    ]);
  });

  it.each([
    ["custom-fields", "Custom fields"],
    ["job-templates", "Job templates"],
    ["notification-emails", "Notification emails"],
    ["project-templates", "Project templates"],
    ["sign-in", "Sign-in & user sync"],
    ["webhooks", "Webhooks"],
  ])("names the settings page %s as the menu does", (subsection, label) => {
    expect(getAppShellBreadcrumbs(`/org/acme/settings/${subsection}`, intl)).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label },
    ]);
  });

  it("returns the settings section verbatim for unknown subsections", () => {
    expect(getAppShellBreadcrumbs("/org/acme/settings/unknown", intl)).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "unknown" },
    ]);
  });

  it("decodes encoded team detail segments", () => {
    expect(getAppShellBreadcrumbs("/org/acme/settings/teams/team%20alpha", intl)).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "Teams", href: "/org/acme/settings/teams" },
      { label: "team alpha" },
    ]);
  });

  it("keeps a malformed team segment untouched when it cannot be decoded", () => {
    expect(getAppShellBreadcrumbs("/org/acme/settings/teams/%E0%A4%A", intl)).toEqual([
      { label: "Settings", href: "/org/acme/settings" },
      { label: "Teams", href: "/org/acme/settings/teams" },
      { label: "%E0%A4%A" },
    ]);
  });

  it("decodes encoded external project ids while keeping hrefs encoded", () => {
    expect(getAppShellBreadcrumbs("/org/acme/projects/ext%3Acrowdin%3A902807/files", intl)).toEqual(
      [
        { label: "Projects", href: "/org/acme/projects" },
        { label: "ext:crowdin:902807", href: "/org/acme/projects/ext%3Acrowdin%3A902807" },
        { label: "Files" },
      ],
    );
  });

  it("ignores unknown project sections and keeps the project crumb", () => {
    expect(
      getAppShellBreadcrumbs("/org/acme/projects/proj_1/unknown-section", intl, {
        projectName: "Checkout",
      }),
    ).toEqual([{ label: "Projects", href: "/org/acme/projects" }, { label: "Checkout" }]);
  });

  it("falls back to the project id when the project name is only whitespace", () => {
    expect(
      getAppShellBreadcrumbs("/org/acme/projects/proj_1/files", intl, { projectName: "   " }),
    ).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "proj_1", href: "/org/acme/projects/proj_1" },
      { label: "Files" },
    ]);
  });
});

describe("Content Editor breadcrumbs", () => {
  it.each(["strings", "files/content-editor"])("uses the project and editor for %s", (section) => {
    expect(
      getAppShellBreadcrumbs(`/en/org/acme/projects/proj_1/${section}`, intl, {
        projectName: "Marketing Site",
      }),
    ).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "Marketing Site", href: "/org/acme/projects/proj_1" },
      { label: "Content Editor" },
    ]);
  });

  it("links the job context when editing a job", () => {
    expect(getAppShellBreadcrumbs("/org/acme/projects/proj_1/jobs/job%201/strings", intl)).toEqual([
      { label: "Projects", href: "/org/acme/projects" },
      { label: "proj_1", href: "/org/acme/projects/proj_1" },
      { label: "Jobs", href: "/org/acme/projects/proj_1/jobs" },
      { label: "job 1", href: "/org/acme/projects/proj_1/jobs/job%201" },
      { label: "Content Editor" },
    ]);
  });
});

describe("the path of every page", () => {
  it.each([
    ["my-team", "My team"],
    ["projects/p1/sync", "[Projects] / [p1] / Sync"],
    ["projects/p1/branches", "[Projects] / [p1] / Branches"],
    ["projects/p1/screenshots", "[Projects] / [p1] / Screenshots"],
    ["projects/p1/releases", "[Projects] / [p1] / Releases"],
    ["projects/p1/strings", "[Projects] / [p1] / Content Editor"],
    ["projects/p1/jobs/j1/strings", "[Projects] / [p1] / [Jobs] / [j1] / Content Editor"],
    ["projects/p1/jobs/j1/quality-check", "[Projects] / [p1] / [Jobs] / Quality check"],
    [
      "glossaries/g1/imports/new",
      "[Glossaries] / [g1] / [Import/export history] / Import glossary",
    ],
    ["glossaries/g1/concepts/c1/history", "[Glossaries] / [g1] / Concept history"],
    ["translation-memories/m1/settings", "[Translation Memories] / [m1] / Settings"],
    ["translation-memories/m1/analysis", "[Translation Memories] / [m1] / Match analysis"],
    ["evals/e1/review", "Evals / Blind review"],
    ["hyperlab/experiments/new", "[Hyperlab] / [Experiments] / New experiment"],
    ["settings/integrations/storage", "[Settings] / [Integrations] / Storage"],
    ["integrations/canva/claim", "[Integrations] / Connect Canva"],
    ["integrations/github/repositories/1/automation", "[Integrations] / Repository automation"],
  ])("ends %s with its own name", (page, expected) => {
    expect(pathNames(`/org/acme/${page}`).join(" / ")).toBe(expected);
  });

  // The open page adds its name after these.
  it.each([
    ["projects/p1/sync/s1", "[Projects] / [p1] / [Sync]"],
    ["projects/p1/releases/flags/f1", "[Projects] / [p1] / [Releases]"],
    ["dictionaries/d1", "[Dictionaries]"],
    ["evals/e1", "[Evals]"],
    ["evals/batches/b1", "[Evals]"],
    ["hyperlab/flags/f1", "[Hyperlab] / [Flags]"],
  ])("links %s to its list", (page, expected) => {
    expect(pathNames(`/org/acme/${page}`).join(" / ")).toBe(expected);
  });

  it("shows the icon of the navigation, and none for a thing that people name", () => {
    const icons = getPath("/org/acme/projects/p1/sync", intl).map(({ icon }) => icon);
    expect(icons).toEqual([ProjectsIcon, undefined, SyncIcon]);
  });
});
