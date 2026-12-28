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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { connections } from "@/packages/projects/syncing-content/content-sync.fixture";
import type { SyncConnections } from "@/packages/projects/syncing-content/content-sync";
import type { ContentSource } from "@/packages/projects/tracking-syncs/content-source";

import { OnboardingWizard } from "@/app/auth/onboarding/_components/onboarding-wizard";

import { WorkspaceSetupFlow } from "./workspace-setup-flow";

const SIGNED_UPLOAD = {
  url: "https://uploads.example.test/signed",
  method: "PUT",
  headers: {},
};

const CONTENT_SYNC = "/api/orgs/:organizationSlug/projects/:projectId/content-sync";

/** The repository that people set up a sync with, once its first run is over. */
const syncedIosApp: ContentSource = {
  id: "sync_1",
  setUpIn: "sync",
  targetId: "sync_1",
  service: "github",
  name: "acme/ios-app",
  resource: null,
  branch: null,
  serviceFolder: "Resources",
  projectFolder: "github/acme/ios-app",
  fileCount: 12,
  bringsIn: true,
  sendsBack: true,
  trigger: "manual",
  alsoOnPush: false,
  nextRunAt: null,
  newContent: "wait",
  status: "synced",
  cause: null,
  filesSkipped: null,
  lastSyncedAt: new Date().toISOString(),
};

/** What a new workspace has: no service is connected yet. */
const nothingConnected: SyncConnections = {
  ...connections,
  connections: [],
  gitlab: { connected: false, available: false, connectionId: null, tokenCanSend: null },
  contentful: { connections: [], connectionId: null, contentTypes: null },
  services: Object.fromEntries(
    Object.keys(connections.services).map((service) => [
      service,
      { status: "not_connected", connections: [] },
    ]),
  ) as unknown as SyncConnections["services"],
};

/** go-svc and the web API as the whole walkthrough sees it: every write succeeds. */
const handlers = [
  http.post("*/v1/organizations", async ({ request }) => {
    const { name } = (await request.json()) as { name: string };
    const slug = name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
    return HttpResponse.json(
      { organization: { id: "org_1", name, slug, workosOrganizationId: "org_workos_1" } },
      { status: 201 },
    );
  }),
  http.post("*/v1/orgs/:organizationSlug/projects", async ({ request }) => {
    const body = (await request.json()) as {
      name: string;
      sourceLocale: string;
      targetLocales: string[];
    };
    return HttpResponse.json({ project: { id: "project_1", ...body } }, { status: 201 });
  }),
  http.post("*/v1/orgs/:organizationSlug/uploads", () =>
    HttpResponse.json({ uploadId: "upload_1", upload: SIGNED_UPLOAD }),
  ),
  http.post("*/v1/orgs/:organizationSlug/projects/:projectId/files", () =>
    HttpResponse.json({ file: { id: "file_1" } }, { status: 201 }),
  ),
  http.get(`*${CONTENT_SYNC}/connections`, () => HttpResponse.json(connections)),
  http.get(`*${CONTENT_SYNC}/sources`, () =>
    HttpResponse.json({
      contentSources: { newContent: "wait", files: [], sources: [syncedIosApp] },
    }),
  ),
  http.post(`*${CONTENT_SYNC}/runs`, () => HttpResponse.json({ run: {} }, { status: 202 })),
  http.post(`*${CONTENT_SYNC}`, () =>
    HttpResponse.json({ sync: { id: syncedIosApp.targetId } }, { status: 201 }),
  ),
  http.post("*/v1/orgs/:organizationSlug/glossaries", async ({ request }) => {
    const body = (await request.json()) as { name: string };
    return HttpResponse.json({ glossary: { id: "glossary_1", ...body } }, { status: 201 });
  }),
  http.post("*/v1/orgs/:organizationSlug/glossaries/:glossaryId/concepts/import/uploads", () =>
    HttpResponse.json({ reportId: "report_1", upload: SIGNED_UPLOAD }),
  ),
  http.post("*/v1/orgs/:organizationSlug/glossaries/:glossaryId/concepts/import", () =>
    HttpResponse.json({ report: { id: "report_1", status: "completed" } }),
  ),
  http.post("*/v1/orgs/:organizationSlug/translation-memories", async ({ request }) => {
    const body = (await request.json()) as { name: string };
    return HttpResponse.json({ memory: { id: "memory_1", ...body } }, { status: 201 });
  }),
  http.post("*/v1/orgs/:organizationSlug/translation-memories/:memoryId/projects", () =>
    HttpResponse.json({ projects: [] }),
  ),
  http.post(
    "*/v1/orgs/:organizationSlug/translation-memories/:memoryId/entries/import/uploads",
    () => HttpResponse.json({ attemptId: "attempt_1", upload: SIGNED_UPLOAD }),
  ),
  http.post("*/v1/orgs/:organizationSlug/translation-memories/:memoryId/entries/import", () =>
    HttpResponse.json({ attemptId: "attempt_1", status: "queued" }, { status: 202 }),
  ),
  http.put(SIGNED_UPLOAD.url, () => new HttpResponse(null, { status: 200 })),
  http.get("*/v1/orgs/:organizationSlug/teams", () =>
    HttpResponse.json({ teams: [{ id: "team_1", slug: "default", name: "Everyone" }] }),
  ),
  http.post("*/v1/orgs/:organizationSlug/members", async ({ request }) => {
    const body = (await request.json()) as { email: string; role: string };
    return HttpResponse.json({ member: { id: body.email, ...body } }, { status: 201 });
  }),
];

const USER_NAME = "Alex Morgan";

/** The whole first run: name the workspace, then the setup steps in that workspace. */
function OnboardingWalkthrough() {
  const [workspace, setWorkspace] = useState<{ slug: string; name: string } | null>(null);

  if (!workspace) {
    return <OnboardingWizard signedInAs={USER_NAME} onCreated={setWorkspace} />;
  }

  return (
    <WorkspaceSetupFlow
      organizationSlug={workspace.slug}
      workspaceName={workspace.name}
      userName={USER_NAME}
      canImportKnowledge
      canInvite
    />
  );
}

const meta = {
  title: "Onboarding/Walkthrough",
  component: OnboardingWalkthrough,
  parameters: { layout: "fullscreen", msw: { handlers } },
} satisfies Meta<typeof OnboardingWalkthrough>;

export default meta;
type Story = StoryObj<typeof meta>;

function pickFile(canvasElement: HTMLElement, extension: string, file: File) {
  const input = canvasElement.querySelector<HTMLInputElement>(`input[accept*=".${extension}"]`);
  if (!input) throw new Error(`No file input accepts .${extension}`);
  // The input itself is hidden, so it takes no pointer.
  return userEvent.setup({ pointerEventsCheck: 0 }).upload(input, file);
}

type Canvas = ReturnType<typeof within>;

async function nameWorkspace(canvas: Canvas) {
  await userEvent.type(canvas.getByLabelText("Workspace name"), "Fernway");
  await userEvent.click(canvas.getByRole("button", { name: "Create workspace" }));
  await canvas.findByText("Create your first project.");
}

async function createProject(canvas: Canvas) {
  await userEvent.type(canvas.getByLabelText("Project name"), "Web app");
  await userEvent.click(canvas.getByRole("button", { name: "Add Spanish (Spain)" }));
  await userEvent.click(canvas.getByRole("button", { name: "Add French (France)" }));
  await userEvent.click(canvas.getByRole("button", { name: "Create project" }));
  await canvas.findByText("Add content to Web app.");
}

async function syncIosApp(canvas: Canvas) {
  await userEvent.click(await canvas.findByRole("button", { name: "Set up sync: GitHub" }));
  const body = within(document.body);
  const dialog = within(await body.findByRole("dialog"));
  await userEvent.click(await dialog.findByRole("button", { name: /^Repository:/ }));
  await userEvent.click(await body.findByRole("option", { name: /acme\/ios-app/ }));
  await userEvent.type(dialog.getByRole("textbox", { name: "Repository folder" }), "Resources");
  await userEvent.type(
    dialog.getByRole("textbox", { name: "Language files" }),
    "{{{{locale}}.strings",
  );
  await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
  await waitFor(() => expect(canvas.getByText("12 files")).toBeInTheDocument());
}

const APP_FILE = new File(['{"nav.home":"Home","nav.settings":"Settings"}'], "app.json", {
  type: "application/json",
});

const FRENCH_FILE = new File(
  [
    '<xliff version="1.2"><file source-language="fr" target-language="de"><body><trans-unit id="a"><source>Accueil</source></trans-unit></body></file></xliff>',
  ],
  "storefront.xliff",
);

/** Every step, from naming the workspace to "You're all set". Open it to click through by hand. */
export const Walkthrough: Story = {
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("1. Name the workspace", () => nameWorkspace(canvas));
    await step("2. Create the first project", () => createProject(canvas));

    await step("3. Upload a file, and sync a repository", async () => {
      await pickFile(canvasElement, "json", APP_FILE);
      await syncIosApp(canvas);
      await userEvent.click(canvas.getByRole("button", { name: "Upload and continue" }));
      await canvas.findByText("Bring your terminology.");
    });

    await step("4. Import a glossary and a translation memory", async () => {
      await pickFile(
        canvasElement,
        "tbx",
        new File(["term,es-ES\nsign in,iniciar sesión\n"], "brand-terms.csv", { type: "text/csv" }),
      );
      await pickFile(
        canvasElement,
        "tmx",
        new File(["source,target\nHello,Hola\n"], "web-app-memory.csv", { type: "text/csv" }),
      );
      await userEvent.click(canvas.getByRole("button", { name: "Import and continue" }));
      await canvas.findByText("Bring your team.");
    });

    await step("5. Invite the team", async () => {
      for (const email of ["camille@company.com", "kenji@company.com"]) {
        await userEvent.type(canvas.getByLabelText("Invite by email"), email);
        await userEvent.click(canvas.getByRole("button", { name: "Add" }));
      }
      await userEvent.click(canvas.getByRole("button", { name: "Send 2 invites" }));
      await canvas.findByText("You're all set.");
    });

    await step("6. See what was set up", async () => {
      await waitFor(() =>
        expect(canvas.getByText("Started importing a glossary")).toBeInTheDocument(),
      );
      await expect(canvas.getByText("Uploaded 1 file")).toBeInTheDocument();
      await expect(canvas.getByText("Started syncing acme/ios-app")).toBeInTheDocument();
      await expect(canvas.getByRole("link", { name: /Start your first job/ })).toBeInTheDocument();
      await expect(canvas.getByText("Started importing a translation memory")).toBeInTheDocument();
      await expect(canvas.getByText("Invited 2 people")).toBeInTheDocument();
    });
  },
};

/** A new workspace: every service still has to be connected. A file in French can't go in. */
export const AddContent: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(`*${CONTENT_SYNC}/connections`, () => HttpResponse.json(nothingConnected)),
        ...handlers,
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await nameWorkspace(canvas);
    await createProject(canvas);
    const connect = await canvas.findByRole("link", { name: "Connect GitHub in a new tab" });
    await expect(connect).toHaveAttribute("target", "_blank");
    await expect(canvas.getByRole("button", { name: "Continue" })).toBeEnabled();
    await pickFile(canvasElement, "json", APP_FILE);
    await pickFile(canvasElement, "xliff", FRENCH_FILE);
    await waitFor(() => expect(canvas.getByText(/Remove it to go on/)).toBeInTheDocument());
    await expect(canvas.getByRole("button", { name: "Upload and continue" })).toBeEnabled();
  },
};

/** A repository in sync, and a file that is ready to upload. */
export const ContentInSync: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await nameWorkspace(canvas);
    await createProject(canvas);
    await syncIosApp(canvas);
    await pickFile(canvasElement, "json", APP_FILE);
    await expect(canvas.queryByText("GitHub")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Upload and continue" })).toBeEnabled(),
    );
  },
};

/** The sync is saved, but its first run didn't start. */
export const SyncDidNotStart: Story = {
  parameters: {
    msw: {
      handlers: [
        http.post(`*${CONTENT_SYNC}/runs`, () => new HttpResponse(null, { status: 500 })),
        ...handlers,
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    await nameWorkspace(canvas);
    await createProject(canvas);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Set up sync: Another service" }),
    );
    const dialog = within(await body.findByRole("dialog"));
    await userEvent.click(await dialog.findByRole("button", { name: /^Content types:/ }));
    await userEvent.click(await body.findByRole("option", { name: /Landing page/ }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(dialog.getByRole("button", { name: "Add sync" }));
    await expect(await canvas.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    await expect(canvas.getAllByText("Marketing site")[0]).toBeVisible();
  },
};
