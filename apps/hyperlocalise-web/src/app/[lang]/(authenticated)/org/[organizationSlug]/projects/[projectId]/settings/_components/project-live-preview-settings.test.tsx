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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ProjectLivePreviewSettings } from "./project-live-preview-settings";

const project = vi.hoisted(() => ({
  contentEditorBehavior: vi.fn(),
  updateContentEditorBehavior: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { project }, loading: false }),
}));

function renderSettings(canManage = true, onDirtyChange = vi.fn()) {
  project.contentEditorBehavior.mockResolvedValue({
    contentEditorBehavior: { livePreviewUrls: ["https://staging.example.com"] },
  });
  project.updateContentEditorBehavior.mockImplementation(
    async (_organization: string, _project: string, body: object) => ({
      contentEditorBehavior: body,
    }),
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" messages={{}}>
        <ProjectLivePreviewSettings
          organizationSlug="acme"
          projectId="project_1"
          canManage={canManage}
          onDirtyChange={onDirtyChange}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("ProjectLivePreviewSettings", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("saves the list of websites", async () => {
    renderSettings();
    const field = await screen.findByLabelText("Staging websites");
    expect(field).toHaveValue("https://staging.example.com");
    expect(screen.queryByRole("button", { name: /^Save/ })).not.toBeInTheDocument();

    await userEvent.type(field, "\nhttp://localhost:3000/{{locale}");
    await userEvent.click(screen.getByRole("button", { name: /^Save/ }));
    expect(project.updateContentEditorBehavior).toHaveBeenCalledWith("acme", "project_1", {
      livePreviewUrls: ["https://staging.example.com", "http://localhost:3000/{locale}"],
    });
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("points at an address that can't be used", async () => {
    renderSettings();
    const field = await screen.findByLabelText("Staging websites");
    await userEvent.type(field, "\nhttp://staging.example.com");

    await userEvent.click(screen.getByRole("button", { name: /^Save/ }));

    expect(screen.getByRole("alert")).toHaveTextContent("Line 2 isn't an https address");
    expect(project.updateContentEditorBehavior).not.toHaveBeenCalled();
  });

  it("tells the page about text that isn't saved", async () => {
    const onDirtyChange = vi.fn();
    renderSettings(true, onDirtyChange);
    await userEvent.type(await screen.findByLabelText("Staging websites"), "/shop");
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);

    await userEvent.click(screen.getByRole("button", { name: /^Cancel/ }));
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("only shows the list to people who can't manage it", async () => {
    renderSettings(false);
    expect(await screen.findByLabelText("Staging websites")).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: /^Save/ })).not.toBeInTheDocument();
  });
});
