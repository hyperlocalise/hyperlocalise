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
// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ProjectContentSyncPage } from "./project-content-sync-page";
import { ProjectCreateSyncDialog } from "./project-create-sync-dialog";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  getConnections: vi.fn(),
  put: vi.fn(),
  post: vi.fn(),
  postRun: vi.fn(),
  delete: vi.fn(),
  getHelpCenter: vi.fn(),
}));

const goSvc = vi.hoisted(() => ({
  listPages: vi.fn(),
  listFolders: vi.fn(),
  cms: {
    listIntercomHelpCenters: vi.fn(),
    listIntercomCollections: vi.fn(),
    listSanityProjects: vi.fn(),
    listSanityDatasets: vi.fn(),
    listSanityTypeNames: vi.fn(),
    listSanityDocumentTypes: vi.fn(),
    discoverWebflow: vi.fn(),
    getStoryblokConnection: vi.fn(),
    discoverStoryblok: vi.fn(),
  },
  marketing: {
    brazeLibrary: vi.fn(),
    brazeCampaigns: vi.fn(),
    customerIoResources: vi.fn(),
  },
}));

const leaveTo = vi.hoisted(() => vi.fn());

vi.mock("@/components/app-shell/store/use-app-shell-breadcrumb", () => ({
  useAppShellBreadcrumbAppend: () => undefined,
}));
vi.mock(
  "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/unsaved-changes-leave-guard",
  () => ({ useUnsavedChangesLeaveGuard: () => ({ leaveGuardDialog: null, leaveTo }) }),
);

vi.mock("@/components/app-shell/org-nav-link", () => ({
  OrgNavLink: (props: { href: string }) => <a {...props} />,
}));

vi.mock("@workos-inc/authkit-nextjs/components", () => ({
  useAuth: () => ({ user: { id: "user_me" } }),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    loading: false,
    client: {
      notion: { listPages: goSvc.listPages },
      googleDrive: { listFolders: goSvc.listFolders },
      cms: goSvc.cms,
      marketing: goSvc.marketing,
    },
  }),
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          "zendesk-connections": {
            ":connectionId": { "help-center": { $get: api.getHelpCenter } },
          },
          projects: {
            ":projectId": {
              "content-sync": {
                $get: api.get,
                $put: api.put,
                $post: api.post,
                $delete: api.delete,
                connections: { $get: api.getConnections },
                runs: { $post: api.postRun },
              },
            },
          },
        },
      },
    },
  },
}));

function jsonResponse(status: number, body: unknown) {
  return { ok: status < 300, status, json: async () => body };
}

const savedSync = {
  id: "sync_1",
  schedule: "hourly",
  nextRunAt: "2026-11-04T01:00:00.000Z",
  updatedAt: "2026-11-04T00:00:00.000Z",
  syncConfig: {
    provider: "github",
    connectionId: "repo_1",
    resourceKey: "acme/web",
    providerFolder: "locales",
    projectFolder: "github/acme/web",
    pathTemplate: "{{locale}}.json",
  },
};

const runs = [
  {
    id: "run_2",
    provider: "github",
    trigger: "manual",
    status: "succeeded",
    pulled: { uploaded: 3, skipped: 1, failed: 0, unmatched: 0 },
    hiddenKeys: [],
    clashes: [],
    sourceWritten: null,
    written: 2,
    heldBack: null,
    listsHeldBack: null,
    conflicts: null,
    notSent: null,
    pushError: null,
    pullRequestUrl: "https://github.com/acme/web/pull/7",
    errorCode: null,
    errorMessage: null,
    startedAt: "2026-11-04T00:30:00.000Z",
    completedAt: "2026-11-04T00:31:00.000Z",
  },
  {
    id: "run_1",
    provider: "github",
    trigger: "scheduled",
    status: "failed",
    pulled: null,
    hiddenKeys: [],
    clashes: [],
    sourceWritten: null,
    written: null,
    heldBack: null,
    listsHeldBack: null,
    conflicts: null,
    notSent: null,
    pushError: null,
    pullRequestUrl: null,
    errorCode: "content_sync_connection_required",
    errorMessage: "Enable this repository in Integrations before syncing.",
    cause: "could_not_connect",
    startedAt: "2026-11-03T23:00:00.000Z",
    completedAt: "2026-11-03T23:01:00.000Z",
  },
];

const gitlabSync = {
  ...savedSync,
  syncConfig: {
    provider: "gitlab",
    connectionId: "42",
    resourceKey: "acme/app",
    providerFolder: "locales",
    projectFolder: "gitlab/acme/app",
    branch: "release",
    pathTemplate: "{{locale}}.json",
  },
};

const gitlabConnected = {
  connected: true,
  available: true,
  connectionId: null,
  tokenCanSend: null as boolean | null,
};
const webConnection = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Website",
  serverUrl: "https://git.acme.example",
  isDefault: true,
};
const codeConnection = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Code",
  serverUrl: "https://gitlab.com",
  isDefault: false,
};

function renderPanel(
  input: {
    canManage?: boolean;
    sync?: unknown;
    connections?: unknown[];
    gitlab?: {
      connected: boolean;
      available: boolean;
      connectionId?: string | null;
      tokenCanSend?: boolean | null;
    };
    gitlabConnections?: unknown[];
    bitbucket?: { connected: boolean; needsReconnect?: boolean; available: boolean };
    contentful?: unknown;
    services?: Record<string, unknown>;
    runs?: unknown[];
    lastSyncedAt?: string;
  } = {},
) {
  api.get.mockResolvedValue(
    jsonResponse(200, {
      contentSync: {
        sync: input.sync === undefined ? savedSync : input.sync,
        runs: input.runs ?? (input.sync === null ? [] : runs),
        lastSyncedAt: input.lastSyncedAt ?? null,
      },
    }),
  );
  api.getConnections.mockResolvedValue(
    jsonResponse(200, {
      connections: input.connections ?? [
        { provider: "github", connectionId: "repo_1", resourceKey: "acme/web", branch: "main" },
      ],
      gitlab: input.gitlab ?? { connected: false, available: false, connectionId: null },
      gitlabConnections: input.gitlabConnections ?? [],
      bitbucket: input.bitbucket ?? { connected: false, needsReconnect: false, available: false },
      contentful: input.contentful ?? { connections: [], connectionId: null, contentTypes: null },
      services: {
        zendesk: { status: "not_connected", connections: [] },
        notion: { status: "not_connected", connections: [] },
        google_drive: { status: "not_connected", connections: [] },
        intercom: { status: "not_connected", connections: [] },
        sanity: { status: "not_connected", connections: [] },
        webflow: { status: "not_connected", connections: [] },
        storyblok: { status: "not_connected", connections: [] },
        braze: { status: "not_connected", connections: [] },
        iterable: { status: "not_connected", connections: [] },
        customer_io: { status: "not_connected", connections: [] },
        loops: { status: "not_connected", connections: [] },
        hubspot: { status: "not_connected", connections: [] },
        mailchimp: { status: "not_connected", connections: [] },
        ...input.services,
      },
      account: null,
    }),
  );
  api.put.mockResolvedValue(jsonResponse(200, { sync: savedSync }));
  api.post.mockResolvedValue(jsonResponse(201, { sync: { ...savedSync, id: "sync_2" } }));
  api.postRun.mockResolvedValue(jsonResponse(202, { run: runs[0] }));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" messages={{}}>
        {input.sync === null ? (
          <ProjectCreateSyncDialog
            organizationSlug="acme"
            projectId="project_1"
            onClose={vi.fn()}
          />
        ) : (
          <ProjectContentSyncPage
            organizationSlug="acme"
            projectId="project_1"
            syncId="sync_1"
            canManage={input.canManage ?? true}
          />
        )}
      </IntlProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("ProjectContentSyncPage", () => {
  it("shows the saved settings and recent runs with their result", async () => {
    renderPanel();

    expect(await screen.findByDisplayValue("locales")).toBeInTheDocument();
    expect(screen.getByDisplayValue("github/acme/web")).toBeInTheDocument();
    expect(screen.getByText(/3 files imported, 1 unchanged/)).toBeInTheDocument();
    expect(screen.getByText(/2 translated files sent/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open pull request" })).toHaveAttribute(
      "href",
      "https://github.com/acme/web/pull/7",
    );
    // A GitHub sync reads the repository's default branch unless another is named here.
    const branch = screen.getByRole("textbox", { name: "Branch" });
    expect(branch).toHaveAttribute("placeholder", "main");
    expect(branch).not.toHaveAttribute("readonly");
    expect(screen.getByDisplayValue("{{locale}}.json")).toBeInTheDocument();
    expect(screen.getByText(/Approved translations go back in a pull request/)).toBeInTheDocument();
    expect(
      screen.getByText(
        "This repository is not turned on in Integrations. Turn it on there or choose another one.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Started by hand")).toBeInTheDocument();
  });

  it("says in the header why the last run stopped and when content last came in", async () => {
    renderPanel({ runs: [runs[1]], lastSyncedAt: "2026-01-04T00:31:00.000Z" });

    expect(await screen.findByText("Couldn't connect")).toBeInTheDocument();
    expect(screen.getByText(/^Last synced/)).toHaveTextContent("Last synced Jan 4");
    // The run itself says that it failed, and its reason is under it.
    expect(screen.getByText("Couldn't sync")).toBeInTheDocument();
  });

  it("counts what the last run left out", async () => {
    renderPanel({
      runs: [{ ...runs[0], pulled: { uploaded: 3, skipped: 1, failed: 2, unmatched: 0 } }],
      lastSyncedAt: "2026-01-04T00:31:00.000Z",
    });

    expect(await screen.findByText("2 files skipped")).toBeInTheDocument();
    expect(screen.getByText("Partly synced")).toBeInTheDocument();
  });

  it("says that a sync without runs hasn't synced yet", async () => {
    renderPanel({ runs: [] });

    expect(await screen.findByText("Not synced yet")).toBeInTheDocument();
    expect(screen.getByText("Starts at the next run")).toBeInTheDocument();
  });

  it("saves edited settings and blocks Sync now until they are saved", async () => {
    const user = userEvent.setup();
    renderPanel();
    const folder = await screen.findByDisplayValue("locales");

    await user.clear(folder);
    await user.type(folder, "i18n");
    expect(screen.getByRole("button", { name: "Sync now" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(api.put).toHaveBeenCalledWith({
      param: { organizationSlug: "acme", projectId: "project_1" },
      query: { syncId: "sync_1" },
      json: {
        schedule: "hourly",
        syncConfig: expect.objectContaining({
          provider: "github",
          connectionId: "repo_1",
          providerFolder: "i18n",
          projectFolder: "github/acme/web",
          pathTemplate: "{{locale}}.json",
        }),
      },
    });
  });

  it("saves the message of the sync's commits", async () => {
    const user = userEvent.setup();
    renderPanel();
    const message = await screen.findByRole("textbox", { name: "Commit message" });
    expect(message).toHaveAttribute("placeholder", "chore(i18n): update translations");

    await user.type(message, " WEB-12 Texts ");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(api.put.mock.lastCall![0].json.syncConfig).toMatchObject({
      commitMessage: "WEB-12 Texts",
    });
  });

  it("sends an empty commit message, so that the saved one goes away", async () => {
    const user = userEvent.setup();
    const syncConfig = { ...savedSync.syncConfig, commitMessage: "WEB-12 Texts" };
    renderPanel({ sync: { ...savedSync, syncConfig } });

    await user.clear(await screen.findByDisplayValue("WEB-12 Texts"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(api.put.mock.lastCall![0].json.syncConfig).toMatchObject({ commitMessage: "" });
  });

  it("saves the repository's existing translations to import, in review unless approved", async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByDisplayValue("locales");

    await user.click(screen.getByRole("combobox", { name: "Existing translations" }));
    await user.click(await screen.findByRole("option", { name: "Import as approved" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
    expect(api.put).toHaveBeenCalledWith(
      expect.objectContaining({
        json: expect.objectContaining({
          syncConfig: expect.objectContaining({
            importExistingTranslations: true,
            existingTranslationStatus: "approved",
          }),
        }),
      }),
    );
  });

  it("saves which Contentful content types to bring in, with nothing a repository has", async () => {
    const user = userEvent.setup();
    renderPanel({
      sync: {
        ...savedSync,
        syncConfig: {
          provider: "contentful",
          connectionId: "space_1",
          resourceKey: "Marketing site",
          providerFolder: "",
          projectFolder: "contentful/site",
          contentTypeIds: ["article"],
        },
      },
      contentful: {
        connections: [
          { id: "space_1", name: "Marketing site", spaceId: "abc", environmentId: "master" },
        ],
        connectionId: "space_1",
        contentTypes: [
          { id: "article", name: "Article" },
          { id: "page", name: "Landing page" },
        ],
      },
    });
    await user.click(await screen.findByRole("button", { name: "Content types: Article" }));
    await user.click(await screen.findByRole("option", { name: "Landing page" }));
    await user.keyboard("{Escape}");
    expect(api.getConnections).toHaveBeenCalledWith(
      expect.objectContaining({
        query: { syncId: "sync_1", contentfulConnectionId: "space_1" },
      }),
    );
    expect(screen.queryByRole("textbox", { name: "Branch" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.put).toHaveBeenCalled());
    expect(api.put.mock.calls[0]![0]).toMatchObject({
      json: {
        syncConfig: { provider: "contentful", contentTypeIds: ["article", "page"] },
      },
    });
    expect(api.put.mock.calls[0]![0].json.syncConfig).not.toHaveProperty("pathTemplate");
  });

  it("adds a Zendesk sync with the sections of the chosen help center", async () => {
    const user = userEvent.setup();
    api.getHelpCenter.mockResolvedValue(
      jsonResponse(200, {
        zendeskHelpCenter: {
          sections: [
            { id: "501", name: "First steps", categoryName: "Getting started" },
            { id: "601", name: "Invoices", categoryName: null },
          ],
        },
      }),
    );
    renderPanel({
      sync: null,
      connections: [],
      services: {
        zendesk: {
          status: "connected",
          connections: [{ id: "help_1", name: "Acme Support", detail: "acme.zendesk.com" }],
        },
      },
    });

    await user.click(await screen.findByRole("button", { name: "Sections: All sections" }));
    await user.click(await screen.findByRole("option", { name: "Invoices" }));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Add sync" }));

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.getHelpCenter).toHaveBeenCalledWith({
      param: { organizationSlug: "acme", connectionId: "help_1" },
    });
    const { syncConfig } = api.post.mock.calls[0]![0].json;
    expect(syncConfig).toMatchObject({
      provider: "zendesk",
      connectionId: "help_1",
      items: [{ kind: "section", id: "601", title: "Invoices" }],
    });
    expect(syncConfig).not.toHaveProperty("pathTemplate");
  });

  it("asks Notion for what people type, and lists pages and databases", async () => {
    const user = userEvent.setup();
    goSvc.listPages.mockImplementation(async (_slug, { query, kind }) => ({
      pages: [{ id: `${kind}-${query}`, title: kind === "page" ? "Handbook" : "Handbook list" }],
      nextCursor: null,
    }));
    renderPanel({
      sync: null,
      connections: [],
      services: { notion: { status: "connected", connections: [] } },
    });

    await user.click(await screen.findByRole("button", { name: /^Pages and databases:/ }));
    expect(await screen.findByRole("option", { name: "Handbook" })).toBeInTheDocument();
    await user.type(screen.getByRole("combobox", { name: /Search/ }), "hand");
    await waitFor(() =>
      expect(goSvc.listPages).toHaveBeenCalledWith(
        "acme",
        { query: "hand", kind: "database" },
        expect.anything(),
      ),
    );
  });

  it("lists only the Google Drive folders that the person added", async () => {
    const user = userEvent.setup();
    const folder = { pathLabel: "My Drive", isFolder: true };
    goSvc.listFolders.mockResolvedValue([
      { ...folder, id: "folder_1", name: "Website", connectedByWorkosUserId: "user_me" },
      { ...folder, id: "folder_2", name: "Payroll", connectedByWorkosUserId: "user_ada" },
    ]);
    renderPanel({
      sync: null,
      connections: [],
      services: { google_drive: { status: "connected", connections: [] } },
    });

    await user.click(await screen.findByRole("button", { name: /^Folders and files:/ }));
    expect(await screen.findByRole("option", { name: /Website/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Payroll/ })).not.toBeInTheDocument();
  });

  it("uses the only Intercom Help Center, and lists its collections", async () => {
    const user = userEvent.setup();
    goSvc.cms.listIntercomHelpCenters.mockResolvedValue({
      helpCenters: [{ id: "77", displayName: "Harbour Help" }],
    });
    goSvc.cms.listIntercomCollections.mockResolvedValue({
      collections: [{ id: "11", name: "Visits" }],
    });
    renderPanel({
      sync: null,
      connections: [],
      services: { intercom: { status: "connected", connections: [] } },
    });

    expect(
      await screen.findByRole("button", { name: "Help Center: Harbour Help" }),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Collections: All collections" }));
    await user.click(await screen.findByRole("option", { name: "Visits" }));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Add sync" }));

    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(goSvc.cms.listIntercomCollections).toHaveBeenCalledWith("acme", "77", expect.anything());
    expect(api.post.mock.calls[0]![0].json.syncConfig).toMatchObject({
      provider: "intercom",
      container: { id: "77", title: "Harbour Help" },
      items: [{ kind: "collection", id: "11", title: "Visits" }],
    });
  });

  it("lists the Sanity document types that can be translated", async () => {
    const user = userEvent.setup();
    goSvc.cms.listSanityProjects.mockResolvedValue({
      projects: [{ id: "ab1", displayName: "Harbour" }],
    });
    goSvc.cms.listSanityDatasets.mockResolvedValue({
      datasets: [{ name: "production" }, { name: "staging" }],
    });
    goSvc.cms.listSanityTypeNames.mockResolvedValue({ typeNames: ["blogPost", "seo"] });
    goSvc.cms.listSanityDocumentTypes.mockResolvedValue({
      types: [
        { name: "blogPost", title: "", i18nMode: "document", languages: ["en", "fr"] },
        { name: "seo", title: "", i18nMode: "none", languages: [] },
      ],
    });
    renderPanel({
      sync: null,
      connections: [],
      services: { sanity: { status: "connected", connections: [] } },
    });

    await user.click(await screen.findByRole("button", { name: /^Dataset:/ }));
    await user.click(await screen.findByRole("option", { name: "staging" }));
    await user.click(await screen.findByRole("button", { name: /^Document types:/ }));
    expect(await screen.findAllByRole("option")).toHaveLength(1);
    expect(goSvc.cms.listSanityTypeNames).toHaveBeenCalledWith(
      "acme",
      "ab1",
      "staging",
      expect.anything(),
    );
  });

  it("says that the Webflow collections couldn't be loaded when Webflow refuses the token", async () => {
    goSvc.cms.discoverWebflow.mockResolvedValue({
      webflowDiscovery: { site: null, collections: [], scopes: {} },
    });
    renderPanel({
      sync: null,
      connections: [],
      services: {
        webflow: { status: "connected", connections: [{ id: "s1", name: "Site", detail: "1" }] },
      },
    });
    expect(await screen.findByText(/Couldn.t load/, {}, { timeout: 8000 })).toBeInTheDocument();
  }, 10_000);

  it("lists the folders of the Storyblok space of the connection", async () => {
    const user = userEvent.setup();
    goSvc.cms.getStoryblokConnection.mockResolvedValue({ storyblokConnection: { spaceId: "284" } });
    goSvc.cms.discoverStoryblok.mockResolvedValue({
      storyblokDiscovery: { folders: [{ id: "5", name: "News", fullSlug: "blog/news" }] },
    });
    renderPanel({
      sync: null,
      connections: [],
      services: {
        storyblok: { status: "connected", connections: [{ id: "c1", name: "Space", detail: "1" }] },
      },
    });
    await user.click(await screen.findByRole("button", { name: /^Folders:/ }));
    expect(await screen.findByRole("option", { name: /blog\/news/ })).toBeInTheDocument();
    expect(goSvc.cms.discoverStoryblok).toHaveBeenCalledWith(
      "acme",
      { connectionId: "c1", spaceId: "284" },
      expect.anything(),
    );
  });

  it("lists the Braze templates when the key may not read campaigns", async () => {
    const user = userEvent.setup();
    goSvc.marketing.brazeLibrary.mockResolvedValue({
      templates: [{ id: "t1", name: "Ferry welcome" }],
      contentBlocks: [{ id: "b1", name: "footer" }],
    });
    goSvc.marketing.brazeCampaigns.mockRejectedValue(new Error("forbidden"));
    renderPanel({
      sync: null,
      connections: [],
      services: { braze: { status: "connected", connections: [] } },
    });
    await user.click(await screen.findByRole("button", { name: /^Messages:/ }));
    expect(await screen.findByRole("option", { name: /Ferry welcome/ })).toBeInTheDocument();
    expect(screen.getAllByRole("option")).toHaveLength(2);
  });

  it("keeps apart Customer.io messages that have the same number", async () => {
    const user = userEvent.setup();
    goSvc.marketing.customerIoResources.mockImplementation(async (_slug, kind) => ({
      campaigns: kind === "campaigns" ? [{ id: "1", name: "Ferry welcome" }] : [],
      broadcasts: kind === "broadcasts" ? [{ id: "1", name: "Storm warning" }] : [],
      newsletters: [],
      transactionalMessages: [],
    }));
    renderPanel({
      sync: null,
      connections: [],
      services: { customer_io: { status: "connected", connections: [] } },
    });
    await user.click(await screen.findByRole("button", { name: /^Messages:/ }));
    await user.click(await screen.findByRole("option", { name: /Storm warning/ }));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Add sync" }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(api.post.mock.calls[0]![0].json.syncConfig).toMatchObject({
      provider: "customer_io",
      items: [{ kind: "broadcast", id: "1", title: "Storm warning" }],
    });
  });

  it("starts a run with Sync now", async () => {
    const user = userEvent.setup();
    renderPanel();

    await user.click(await screen.findByRole("button", { name: "Sync now" }));

    await waitFor(() => expect(api.postRun).toHaveBeenCalledTimes(1));
  });

  it("is read-only for people who cannot change project settings", async () => {
    renderPanel({ canManage: false });

    expect(await screen.findByText("locales")).toBeInTheDocument();
    expect(screen.queryByDisplayValue("locales")).not.toBeInTheDocument();
    expect(
      screen.getByText("Ask an admin or localization manager to change this sync.", {
        exact: false,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sync now" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    expect(api.getConnections).not.toHaveBeenCalled();
  });

  it("points to Integrations when there is no repository to choose", async () => {
    renderPanel({ sync: null, connections: [] });

    expect(
      await screen.findByText(
        "No service is connected yet. Connect one in Integrations, then add a sync here.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Integrations" })).toHaveAttribute(
      "href",
      "/org/acme/integrations",
    );
  });

  it("doesn't save until a repository and both folders are filled in, and says what is missing", async () => {
    const user = userEvent.setup();
    renderPanel();
    const folder = await screen.findByDisplayValue("locales");

    await user.clear(folder);
    expect(screen.getByText("Save your changes before syncing.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("1 field to fix")).toBeInTheDocument();
    expect(folder).toHaveAttribute("aria-invalid", "true");
    expect(api.put).not.toHaveBeenCalled();
  });

  it("blocks Sync now and Remove while a run is going", async () => {
    renderPanel({ runs: [{ ...runs[0], status: "running", pulled: null, written: null }] });

    expect(
      await screen.findByText("A sync is running. You can start another when it finishes."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sync now/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("button", { name: "Remove sync" })).toBeDisabled();
  });

  it("flags a saved repository that is no longer enabled", async () => {
    renderPanel({ connections: [] });

    await waitFor(() =>
      expect(
        screen.getAllByText(
          "This repository is not turned on in Integrations. Turn it on there or choose another one.",
        ),
      ).toHaveLength(2),
    );
    expect(screen.getByRole("button", { name: "Sync now" })).toBeDisabled();
  });

  it("shows a translated message for a known save error", async () => {
    const user = userEvent.setup();
    renderPanel();
    api.put.mockResolvedValue(
      jsonResponse(409, {
        error: "content_sync_automation_overlap",
        message: "An active content sync automation already syncs this repository folder.",
      }),
    );
    const folder = await screen.findByDisplayValue("locales");

    await user.type(folder, "/web");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "A content sync automation already syncs this repository folder into the project. Pause it on the Automations page first.",
      ),
    );
  });

  it("flags an unsafe folder before saving", async () => {
    const user = userEvent.setup();
    renderPanel();
    const folder = await screen.findByDisplayValue("locales");

    await user.clear(folder);
    await user.type(folder, "locales\\en");
    expect(folder).not.toHaveAttribute("aria-invalid", "true");
    await user.tab();

    expect(
      screen.getByText("Use a plain folder path, such as locales or app/locales."),
    ).toBeInTheDocument();
    expect(folder).toHaveAttribute("aria-invalid", "true");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(api.put).not.toHaveBeenCalled();
  });

  it("follows the chosen repository's default project folder until the folder is edited", async () => {
    const user = userEvent.setup();
    renderPanel({
      sync: null,
      connections: [
        { provider: "gitlab", connectionId: "42", resourceKey: "acme/app" },
        { provider: "gitlab", connectionId: "43", resourceKey: "acme/docs" },
      ],
      gitlab: gitlabConnected,
    });
    const projectFolder = await screen.findByRole("textbox", { name: "Project folder" });

    await user.click(screen.getByRole("button", { name: /^Repository:/ }));
    await user.click(await screen.findByRole("option", { name: "acme/app" }));
    expect(projectFolder).toHaveValue("gitlab/acme/app");

    await user.click(screen.getByRole("button", { name: /^Repository:/ }));
    await user.click(await screen.findByRole("option", { name: "acme/docs" }));
    expect(projectFolder).toHaveValue("gitlab/acme/docs");

    await user.clear(projectFolder);
    await user.type(projectFolder, "docs");
    await user.click(screen.getByRole("button", { name: /^Repository:/ }));
    await user.click(await screen.findByRole("option", { name: "acme/app" }));
    expect(projectFolder).toHaveValue("docs");
  });

  it("shows the stored text for a run error it has no message for", async () => {
    renderPanel({
      runs: [
        {
          ...runs[1],
          errorCode: "content_sync_provider_not_ready",
          errorMessage: "Content sync for gitlab is not available yet.",
        },
        { ...runs[1], id: "run_0", errorCode: "something_new", errorMessage: null },
      ],
    });

    expect(
      await screen.findByText("Content sync for gitlab is not available yet."),
    ).toBeInTheDocument();
    expect(screen.getByText("The sync stopped unexpectedly.")).toBeInTheDocument();
  });

  it("goes back to the Sync page once the sync is removed", async () => {
    const user = userEvent.setup();
    renderPanel();
    api.delete.mockResolvedValue({ ok: true, status: 204 });

    await user.click(await screen.findByRole("button", { name: "Remove sync" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Remove sync" }),
    );

    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith("/org/acme/projects/project_1/sync"));
    expect(api.delete).toHaveBeenCalledWith(
      expect.objectContaining({ query: { syncId: "sync_1" } }),
    );
  });

  it("explains a refused removal while a run is going", async () => {
    const user = userEvent.setup();
    renderPanel();
    api.delete.mockResolvedValue(jsonResponse(409, { error: "content_sync_in_progress" }));

    await user.click(await screen.findByRole("button", { name: "Remove sync" }));
    await user.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Remove sync" }),
    );

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "A sync is running. Remove the sync once it finishes.",
      ),
    );
  });

  describe("Bitbucket", () => {
    it("sets up a new Bitbucket sync with its language file paths", async () => {
      const user = userEvent.setup();
      renderPanel({
        sync: null,
        connections: [
          { provider: "bitbucket", connectionId: "{r1}", resourceKey: "acme/site", branch: "main" },
        ],
        bitbucket: { connected: true, available: true },
      });

      await user.click(await screen.findByRole("combobox", { name: "Service" }));
      await user.click(await screen.findByRole("option", { name: "Bitbucket" }));
      expect(screen.queryByRole("combobox", { name: /connection/ })).not.toBeInTheDocument();
      await user.click(await screen.findByRole("button", { name: /^Repository:/ }));
      await user.click(await screen.findByRole("option", { name: "acme/site" }));
      expect(screen.getByRole("textbox", { name: "Branch" })).toHaveAttribute(
        "placeholder",
        "main",
      );
      await user.type(screen.getByRole("textbox", { name: "Repository folder" }), "locales");
      await user.type(screen.getByRole("textbox", { name: "Language files" }), "{{{{locale}}.json");
      expect(screen.getByRole("textbox", { name: "Project folder" })).toHaveValue(
        "bitbucket/acme/site",
      );
      await user.click(
        screen.getByRole("checkbox", { name: "Run each time someone pushes to the branch" }),
      );
      await user.click(screen.getByRole("button", { name: "Add sync" }));

      await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
      expect(api.post).toHaveBeenCalledWith({
        param: { organizationSlug: "acme", projectId: "project_1" },
        json: {
          schedule: "manual",
          syncConfig: {
            provider: "bitbucket",
            connectionId: "{r1}",
            resourceKey: "acme/site",
            providerFolder: "locales",
            projectFolder: "bitbucket/acme/site",
            pathTemplate: "{{locale}}.json",
            commitMessage: "",
            syncOnPush: true,
          },
        },
      });
      expect(leaveTo).toHaveBeenCalledWith("/org/acme/projects/project_1/sync/sync_2");
    });

    it("says Bitbucket must be connected again when the workspace connection lapsed", async () => {
      const user = userEvent.setup();
      renderPanel({
        sync: null,
        connections: [],
        bitbucket: { connected: true, needsReconnect: true, available: false },
      });

      await user.click(await screen.findByRole("combobox", { name: "Service" }));
      await user.click(await screen.findByRole("option", { name: "Bitbucket" }));
      expect(
        await screen.findByText(/Bitbucket needs to be connected again in Integrations/),
      ).toBeInTheDocument();
    });

    it("points to Integrations when the workspace has no Bitbucket connection", async () => {
      const user = userEvent.setup();
      renderPanel({
        sync: null,
        connections: [],
        gitlab: { connected: true, available: true, connectionId: null },
      });

      await user.click(await screen.findByRole("combobox", { name: "Service" }));
      expect(await screen.findByRole("option", { name: "Bitbucket Not set up" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });
  });

  describe("GitLab", () => {
    it("shows a saved GitLab sync and saves its branch and language file paths", async () => {
      const user = userEvent.setup();
      renderPanel({
        sync: gitlabSync,
        runs: [],
        connections: [{ provider: "gitlab", connectionId: "42", resourceKey: "acme/app" }],
        gitlab: gitlabConnected,
      });
      const branch = await screen.findByRole("textbox", { name: "Branch" });
      expect(branch).toHaveValue("release");
      expect(screen.getByRole("textbox", { name: "Language files" })).toHaveValue(
        "{{locale}}.json",
      );

      await user.clear(branch);
      await user.click(
        screen.getByRole("checkbox", { name: "Run each time someone pushes to the branch" }),
      );
      await user.click(screen.getByRole("button", { name: "Save changes" }));

      await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
      expect(api.put).toHaveBeenCalledWith({
        param: { organizationSlug: "acme", projectId: "project_1" },
        query: { syncId: "sync_1" },
        json: {
          schedule: "hourly",
          syncConfig: {
            provider: "gitlab",
            connectionId: "42",
            resourceKey: "acme/app",
            providerFolder: "locales",
            projectFolder: "gitlab/acme/app",
            pathTemplate: "{{locale}}.json",
            commitMessage: "",
            syncOnPush: true,
          },
        },
      });
    });

    it("offers the workspace's GitLab connections once there are two, lists the chosen one's projects and saves it", async () => {
      const user = userEvent.setup();
      renderPanel({
        sync: gitlabSync,
        runs: [],
        connections: [{ provider: "gitlab", connectionId: "42", resourceKey: "acme/app" }],
        gitlab: { ...gitlabConnected, connectionId: webConnection.id },
        gitlabConnections: [webConnection, codeConnection],
      });
      const picker = await screen.findByRole("combobox", { name: "GitLab connection" });
      expect(picker).toHaveTextContent("Website (git.acme.example) (default)");
      expect(api.getConnections).toHaveBeenLastCalledWith({
        param: { organizationSlug: "acme", projectId: "project_1" },
        query: { syncId: "sync_1" },
      });

      // Another connection lists other projects, so the repository is chosen again. While they
      // load, the pickers stay in place with the previous answer.
      let answer: (response: ReturnType<typeof jsonResponse>) => void = () => {};
      api.getConnections.mockImplementation(
        () => new Promise<ReturnType<typeof jsonResponse>>((resolve) => (answer = resolve)),
      );
      await user.click(picker);
      await user.click(await screen.findByRole("option", { name: "Code" }));
      await waitFor(() =>
        expect(api.getConnections).toHaveBeenLastCalledWith({
          param: { organizationSlug: "acme", projectId: "project_1" },
          query: { syncId: "sync_1", gitlabConnectionId: codeConnection.id },
        }),
      );
      expect(screen.getByRole("combobox", { name: "GitLab connection" })).toHaveTextContent("Code");
      expect(screen.getByRole("button", { name: /^Repository:/ })).toBeTruthy();
      answer(
        jsonResponse(200, {
          connections: [{ provider: "gitlab", connectionId: "9", resourceKey: "code/site" }],
          gitlab: { ...gitlabConnected, connectionId: codeConnection.id },
          gitlabConnections: [webConnection, codeConnection],
          bitbucket: { connected: false, needsReconnect: false, available: false },
          contentful: { connections: [], connectionId: null, contentTypes: null },
        }),
      );
      await user.click(screen.getByRole("button", { name: "Save changes" }));
      expect(api.put).not.toHaveBeenCalled();
      await user.click(screen.getByRole("button", { name: /^Repository:/ }));
      await user.click(await screen.findByRole("option", { name: "code/site" }));
      await user.click(screen.getByRole("button", { name: "Save changes" }));

      await waitFor(() => expect(api.put).toHaveBeenCalledTimes(1));
      expect(api.put.mock.calls[0]?.[0]).toMatchObject({
        json: {
          syncConfig: {
            provider: "gitlab",
            connectionId: "9",
            resourceKey: "code/site",
            gitlabConnectionId: codeConnection.id,
          },
        },
      });
    });

    it("keeps the connection picker away with one connection, and flags a sync whose connection was removed", async () => {
      renderPanel({
        sync: gitlabSync,
        runs: [],
        connections: [{ provider: "gitlab", connectionId: "42", resourceKey: "acme/app" }],
        gitlab: { ...gitlabConnected, connectionId: webConnection.id },
        gitlabConnections: [webConnection],
      });
      await screen.findByRole("textbox", { name: "Branch" });
      expect(screen.queryByRole("combobox", { name: "GitLab connection" })).toBeNull();
      cleanup();

      renderPanel({
        sync: {
          ...gitlabSync,
          syncConfig: { ...gitlabSync.syncConfig, gitlabConnectionId: codeConnection.id },
        },
        runs: [],
        connections: [],
        gitlab: { connected: true, available: false, connectionId: codeConnection.id },
        gitlabConnections: [webConnection],
      });
      const picker = await screen.findByRole("combobox", { name: "GitLab connection" });
      expect(picker).toHaveTextContent("Removed connection");
      expect(screen.getByText(/removed in Integrations. Choose another connection/)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Sync now" })).toBeDisabled();
      cleanup();

      // With no connection left, the way out is Integrations, not the picker.
      renderPanel({
        sync: {
          ...gitlabSync,
          syncConfig: { ...gitlabSync.syncConfig, gitlabConnectionId: codeConnection.id },
        },
        runs: [],
        connections: [],
        gitlab: { connected: false, available: false, connectionId: codeConnection.id },
        gitlabConnections: [],
      });
      await screen.findByRole("combobox", { name: "GitLab connection" });
      expect(screen.getByText(/Add a connection there, then choose it here/)).toBeTruthy();
    });

    it("marks a repository the connection can only pull from, and says why it can't send", async () => {
      renderPanel({
        sync: gitlabSync,
        runs: [],
        connections: [
          { provider: "gitlab", connectionId: "42", resourceKey: "acme/app", canSend: false },
        ],
        gitlab: gitlabConnected,
      });
      const picker = await screen.findByRole("button", { name: /^Repository:/ });
      expect(picker).toHaveTextContent("acme/app");
      expect(screen.getByText("Import only")).toBeInTheDocument();
      expect(screen.getByText(/role on this repository as below Developer/)).toBeTruthy();
      cleanup();

      renderPanel({
        sync: gitlabSync,
        runs: [],
        connections: [
          {
            provider: "gitlab",
            connectionId: "42",
            resourceKey: "acme/app",
            canSend: false,
            canRead: false,
          },
        ],
        gitlab: { ...gitlabConnected, tokenCanSend: false },
      });
      expect(await screen.findByRole("button", { name: /^Repository:/ })).toHaveTextContent(
        "acme/app",
      );
      expect(screen.getByText("No access to files")).toBeInTheDocument();
      expect(screen.getByText(/can't read this repository's files/)).toBeTruthy();
      // Both limits are said at once, so fixing one doesn't reveal the other later.
      expect(screen.getByText(/token is read-only/)).toBeTruthy();
      cleanup();

      renderPanel({
        sync: gitlabSync,
        runs: [],
        connections: [
          { provider: "gitlab", connectionId: "42", resourceKey: "acme/app", canSend: true },
        ],
        gitlab: { ...gitlabConnected, tokenCanSend: false },
      });
      await screen.findByRole("button", { name: /^Repository:/ });
      expect(screen.getByText(/token is read-only/)).toBeTruthy();
      expect(screen.queryByText(/import only/)).toBeNull();
    });

    it("labels a GitLab run's review link as a merge request", async () => {
      renderPanel({
        sync: gitlabSync,
        runs: [
          {
            ...runs[0],
            provider: "gitlab",
            pullRequestUrl: "https://gitlab.example/acme/app/-/merge_requests/3",
          },
        ],
        connections: [
          { provider: "gitlab", connectionId: "42", resourceKey: "acme/app", branch: null },
        ],
        gitlab: gitlabConnected,
      });

      expect(await screen.findByRole("link", { name: "Open merge request" })).toHaveAttribute(
        "href",
        "https://gitlab.example/acme/app/-/merge_requests/3",
      );
      expect(
        screen.getByText(/Approved translations go back in a merge request/),
      ).toBeInTheDocument();
    });

    it("sets up a GitLab sync once the language file paths name the language", async () => {
      const user = userEvent.setup();
      renderPanel({
        sync: null,
        connections: [
          { provider: "github", connectionId: "repo_1", resourceKey: "acme/web" },
          { provider: "gitlab", connectionId: "42", resourceKey: "acme/app" },
        ],
        gitlab: gitlabConnected,
      });

      // A new sync starts with the first service that is set up, and lists only its repositories.
      await user.click(await screen.findByRole("combobox", { name: "Service" }));
      await user.click(await screen.findByRole("option", { name: "GitLab" }));
      await user.click(await screen.findByRole("button", { name: /^Repository:/ }));
      expect(screen.queryByRole("option", { name: "acme/web" })).not.toBeInTheDocument();
      await user.click(await screen.findByRole("option", { name: "acme/app" }));
      expect(screen.getByRole("textbox", { name: "Project folder" })).toHaveValue(
        "gitlab/acme/app",
      );
      await user.type(screen.getByRole("textbox", { name: "Repository folder" }), "locales");

      const paths = screen.getByRole("textbox", { name: "Language files" });
      await user.type(paths, "messages.json");
      await user.tab();
      expect(paths).toHaveAttribute("aria-invalid", "true");
      await user.click(screen.getByRole("button", { name: "Add sync" }));
      expect(api.post).not.toHaveBeenCalled();

      await user.clear(paths);
      // userEvent reads { as a key descriptor, so it is typed doubled.
      await user.type(paths, "{{{{locale}}.json");
      expect(paths).toHaveValue("{{locale}}.json");
      await user.click(screen.getByRole("button", { name: "Add sync" }));

      await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
      expect(api.post.mock.calls[0]![0].json.syncConfig).toEqual({
        provider: "gitlab",
        connectionId: "42",
        resourceKey: "acme/app",
        providerFolder: "locales",
        projectFolder: "gitlab/acme/app",
        pathTemplate: "{{locale}}.json",
        commitMessage: "",
      });
    });

    it("starts a new sync with the service that is set up, and says how to set up the others", async () => {
      const user = userEvent.setup();
      renderPanel({
        sync: null,
        connections: [{ provider: "gitlab", connectionId: "42", resourceKey: "acme/app" }],
        gitlab: gitlabConnected,
      });

      expect(await screen.findByRole("combobox", { name: "Service" })).toHaveTextContent("GitLab");
      await user.click(await screen.findByRole("combobox", { name: "Service" }));
      expect(await screen.findByRole("option", { name: "GitHub Not set up" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(screen.getByRole("option", { name: "GitLab" })).not.toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(screen.getByRole("option", { name: "Bitbucket Not set up" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(screen.getByText("Connect more services in Integrations")).toBeInTheDocument();
    });

    it("keeps a saved GitHub sync's service and can't switch it to an unconnected GitLab", async () => {
      const user = userEvent.setup();
      renderPanel();

      await user.click(await screen.findByRole("combobox", { name: "Service" }));
      expect(await screen.findByRole("option", { name: "GitHub" })).not.toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(screen.getByRole("option", { name: "GitLab Not set up" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(screen.getByText("Connect more services in Integrations")).toBeInTheDocument();
    });

    it("keeps a saved GitLab sync's service after GitLab is disconnected", async () => {
      const user = userEvent.setup();
      renderPanel({ sync: gitlabSync, connections: [] });

      await user.click(await screen.findByRole("combobox", { name: "Service" }));
      expect(await screen.findByRole("option", { name: "GitLab" })).not.toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(screen.getByRole("option", { name: "GitHub Not set up" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      expect(
        screen.getByText(/Connect GitLab in Integrations to sync from GitLab\./),
      ).toBeInTheDocument();
    });

    it("does not call a saved GitLab repository missing while the server can't be read", async () => {
      renderPanel({
        sync: gitlabSync,
        connections: [],
        gitlab: { connected: true, available: false },
      });

      expect(
        await screen.findByText(
          "Couldn't list the GitLab repositories. Check the connection in Integrations.",
        ),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(
          "The workspace's GitLab token can't see this repository. Choose it again.",
        ),
      ).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sync now" })).toBeEnabled();
    });

    it("lists the keys a run found changed on both sides, and source files sent", async () => {
      const user = userEvent.setup();
      renderPanel({
        sync: gitlabSync,
        connections: [
          { provider: "gitlab", connectionId: "42", resourceKey: "acme/app", branch: null },
        ],
        gitlab: gitlabConnected,
        runs: [
          {
            ...runs[0],
            provider: "gitlab",
            written: 1,
            sourceWritten: 1,
            clashes: [{ path: "gitlab/acme/app/en.json", keys: ["home.title"], keyCount: 1 }],
          },
        ],
      });

      await user.click(
        await screen.findByText(
          "Kept Hyperlocalise's text for 1 string also changed in the repository",
        ),
      );
      expect(screen.getByText("home.title")).toBeInTheDocument();
      expect(
        screen.getByText("1 source file sent with edits from Hyperlocalise"),
      ).toBeInTheDocument();
    });

    it("shows files left out and keys a run hid, and a GitLab run's own error text", async () => {
      const user = userEvent.setup();
      renderPanel({
        sync: gitlabSync,
        connections: [
          { provider: "gitlab", connectionId: "42", resourceKey: "acme/app", branch: null },
        ],
        gitlab: gitlabConnected,
        runs: [
          {
            ...runs[0],
            provider: "gitlab",
            pullRequestUrl: null,
            written: 0,
            heldBack: 2,
            listsHeldBack: 1,
            conflicts: 1,
            notSent: 1,
            pushError: {
              code: "content_sync_connection_required",
              message: "The token can't write.",
            },
            pulled: { uploaded: 1, skipped: 0, failed: 0, unmatched: 2 },
            hiddenKeys: [
              { path: "gitlab/acme/app/en.json", keys: ["home.title", "home.body"], keyCount: 22 },
            ],
          },
          {
            ...runs[1],
            provider: "gitlab",
            errorMessage:
              "The workspace's GitLab token was refused. Check the connection in Integrations.",
          },
        ],
      });

      expect(
        await screen.findByText("2 files in the folder didn't match the language file paths"),
      ).toBeInTheDocument();
      await user.click(
        screen.getByText("22 keys were hidden because the repository no longer has them"),
      );
      expect(screen.getByText("home.title, home.body")).toBeInTheDocument();
      expect(screen.getByText(/and 20 more/)).toBeInTheDocument();
      // A refused write explains itself instead of "no new translations".
      expect(screen.queryByText("No new translations to send")).not.toBeInTheDocument();
      expect(screen.getByText(/2 language files wait until every translation/)).toBeInTheDocument();
      expect(screen.getByText(/1 list was left as the repository has it/)).toBeInTheDocument();
      expect(
        screen.getByText(/1 language file wasn't sent because two source files/),
      ).toBeInTheDocument();
      expect(screen.getByText(/1 file wasn't sent back/)).toBeInTheDocument();
      expect(
        screen.getByText("Translations weren't sent: The token can't write."),
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "The workspace's GitLab token was refused. Check the connection in Integrations.",
        ),
      ).toBeInTheDocument();
    });
  });
});
