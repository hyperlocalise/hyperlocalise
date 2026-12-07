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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ProjectDefaultJobTemplateSettings } from "./project-default-job-template-settings";

const mocks = vi.hoisted(() => ({
  listJobTemplates: vi.fn(),
  updateProject: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          "job-templates": { $get: (...args: unknown[]) => mocks.listJobTemplates(...args) },
        },
      },
    },
  },
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { project: { update: (...args: unknown[]) => mocks.updateProject(...args) } },
    loading: false,
  }),
}));

function renderSettings(defaultJobTemplateId: string | null) {
  mocks.listJobTemplates.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      jobTemplates: [
        { id: "jt-mtpe", name: "MTPE (post-edit)" },
        { id: "jt-tep", name: "TEP (edit, proofread)" },
      ],
    }),
  });
  mocks.updateProject.mockResolvedValue({ project: {} });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" messages={{}}>
        <ProjectDefaultJobTemplateSettings
          organizationSlug="acme"
          projectId="project_1"
          defaultJobTemplateId={defaultJobTemplateId}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("ProjectDefaultJobTemplateSettings", () => {
  it("saves the job template picked from the workspace's job templates", async () => {
    const user = userEvent.setup();
    renderSettings(null);
    const select = await screen.findByRole("combobox", { name: "Default job template" });
    await waitFor(() => expect(select).not.toHaveAttribute("data-disabled"));
    expect(select).toHaveTextContent("None");

    await user.click(select);
    await user.click(await screen.findByRole("option", { name: "TEP (edit, proofread)" }));

    await waitFor(() =>
      expect(mocks.updateProject).toHaveBeenCalledWith("acme", "project_1", {
        defaultJobTemplateId: "jt-tep",
      }),
    );
    expect(mocks.listJobTemplates).toHaveBeenCalledWith({
      param: { organizationSlug: "acme" },
      query: {},
    });
  });

  it("clears the default job template with None", async () => {
    const user = userEvent.setup();
    renderSettings("jt-mtpe");
    const select = await screen.findByRole("combobox", { name: "Default job template" });
    await waitFor(() => expect(select).toHaveTextContent("MTPE (post-edit)"));

    await user.click(select);
    await user.click(await screen.findByRole("option", { name: "None" }));

    await waitFor(() =>
      expect(mocks.updateProject).toHaveBeenCalledWith("acme", "project_1", {
        defaultJobTemplateId: null,
      }),
    );
  });

  it("keeps a saved job template that is no longer active selectable", async () => {
    renderSettings("jt-archived");
    const select = await screen.findByRole("combobox", { name: "Default job template" });
    await waitFor(() => expect(select).toHaveTextContent("Archived or deleted job template"));
    expect(mocks.updateProject).not.toHaveBeenCalled();
  });
});
