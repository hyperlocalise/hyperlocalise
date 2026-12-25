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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { ProjectRepositoriesPanel } from "./project-repositories-panel";

const linked = [
  { provider: "bitbucket", fullName: "acme/web", label: "Web", pathHint: "src/**" },
  { provider: "github", fullName: "acme/ios", label: null, pathHint: null },
];

function repositoriesHandlers(input: { repositories?: typeof linked; bitbucketFails?: boolean }) {
  return [
    http.get("/api/orgs/:organizationSlug/projects/:projectId/repositories", () =>
      HttpResponse.json({
        projectRepositories: {
          source: input.repositories ? "project" : "workspace",
          editable: true,
          repositories: input.repositories ?? [],
        },
      }),
    ),
    http.put("/api/orgs/:organizationSlug/projects/:projectId/repositories", async ({ request }) =>
      HttpResponse.json({
        projectRepositories: {
          source: "project",
          editable: true,
          repositories: ((await request.json()) as { repositories: typeof linked }).repositories,
        },
      }),
    ),
    http.get("/api/orgs/:organizationSlug/github-installation/repositories", () =>
      HttpResponse.json({ error: "unavailable" }, { status: 503 }),
    ),
    http.get("/api/orgs/:organizationSlug/gitlab/projects", () =>
      HttpResponse.json({ error: "unavailable" }, { status: 503 }),
    ),
    http.get("*/v1/orgs/:organizationSlug/bitbucket/repositories", () =>
      input.bitbucketFails
        ? HttpResponse.json({ error: "bitbucket_unavailable" }, { status: 503 })
        : HttpResponse.json({
            connected: true,
            repositories: [{ uuid: "{a}", fullName: "acme/docs", mainBranch: "main" }],
          }),
    ),
  ];
}

const meta = {
  title: "App/Project settings/Code repositories",
  component: ProjectRepositoriesPanel,
  args: { organizationSlug: "acme", projectId: "project_1", canManage: true },
  parameters: { layout: "padded" },
} satisfies Meta<typeof ProjectRepositoriesPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  parameters: { msw: { handlers: repositoriesHandlers({}) } },
  play: async ({ canvas }) => {
    const add = await canvas.findByRole("button", { name: "Add repository" });
    // It opens once the project's own repositories have loaded.
    await waitFor(() => expect(add).toBeEnabled());
    await userEvent.click(add);
    const message = await screen.findByText("acme/docs");
    await waitFor(() => expect(message).toBeVisible());
  },
};

export const Linked: Story = {
  parameters: { msw: { handlers: repositoriesHandlers({ repositories: linked }) } },
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText("acme/web")).toBeVisible());
  },
};

/** Save only shows while something changed. It stays a moment longer to say "Saved". */
export const Saved: Story = {
  parameters: { msw: { handlers: repositoriesHandlers({ repositories: linked }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Move acme/ios up" }));
    const save = canvas.getByRole("button", { name: /^Save/ });
    await userEvent.click(save);
    await waitFor(() => expect(save).toHaveTextContent("Saved"));
    await expect(canvas.queryByRole("button", { name: /^Discard/ })).not.toBeInTheDocument();
    await waitFor(() => expect(save).not.toBeInTheDocument(), { timeout: 4000 });
  },
};

export const ReadOnly: Story = {
  args: { canManage: false },
  parameters: { msw: { handlers: repositoriesHandlers({ repositories: linked }) } },
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText("acme/web")).toBeVisible());
    await expect(canvas.queryByRole("button", { name: "Add repository" })).toBeNull();
  },
};

export const RepositoriesUnavailable: Story = {
  parameters: { msw: { handlers: repositoriesHandlers({ bitbucketFails: true }) } },
  play: async ({ canvas }) => {
    const add = await canvas.findByRole("button", { name: "Add repository" });
    // It opens once the project's own repositories have loaded.
    await waitFor(() => expect(add).toBeEnabled());
    await userEvent.click(add);
    const message = await screen.findByText(/Couldn't load repositories/);
    await waitFor(() => expect(message).toBeVisible());
  },
};
