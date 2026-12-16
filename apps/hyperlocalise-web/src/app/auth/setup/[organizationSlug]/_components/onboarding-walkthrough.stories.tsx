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

import { OnboardingWizard } from "@/app/auth/onboarding/_components/onboarding-wizard";

import { WorkspaceSetupFlow } from "./workspace-setup-flow";

const SIGNED_UPLOAD = {
  url: "https://uploads.example.test/signed",
  method: "PUT",
  headers: {},
};

/** go-svc as the whole walkthrough sees it: every write succeeds. */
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
  return userEvent.upload(input, file);
}

/** Every step, from naming the workspace to "You're all set". Open it to click through by hand. */
export const Walkthrough: Story = {
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("1. Name the workspace", async () => {
      await userEvent.type(canvas.getByLabelText("Workspace name"), "Fernway");
      await userEvent.click(canvas.getByRole("button", { name: "Create workspace" }));
      await canvas.findByText("Create your first project.");
    });

    await step("2. Create the first project", async () => {
      await userEvent.type(canvas.getByLabelText("Project name"), "Web app");
      await userEvent.click(canvas.getByRole("button", { name: "Add Spanish (Spain)" }));
      await userEvent.click(canvas.getByRole("button", { name: "Add French (France)" }));
      await userEvent.click(canvas.getByRole("button", { name: "Create project" }));
      await canvas.findByText("Bring your terminology.");
    });

    await step("3. Import a glossary and a translation memory", async () => {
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

    await step("4. Invite the team", async () => {
      for (const email of ["camille@company.com", "kenji@company.com"]) {
        await userEvent.type(canvas.getByLabelText("Invite by email"), email);
        await userEvent.click(canvas.getByRole("button", { name: "Add" }));
      }
      await userEvent.click(canvas.getByRole("button", { name: "Send 2 invites" }));
      await canvas.findByText("You're all set.");
    });

    await step("5. See what was set up", async () => {
      await waitFor(() =>
        expect(canvas.getByText("Started importing a glossary")).toBeInTheDocument(),
      );
      await expect(canvas.getByText("Started importing a translation memory")).toBeInTheDocument();
      await expect(canvas.getByText("Invited 2 people")).toBeInTheDocument();
    });
  },
};
