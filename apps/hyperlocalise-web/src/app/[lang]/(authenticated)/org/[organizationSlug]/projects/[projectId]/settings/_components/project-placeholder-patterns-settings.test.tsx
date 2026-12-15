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

import { ProjectPlaceholderPatternsSettings } from "./project-placeholder-patterns-settings";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: {
            ":projectId": {
              "placeholder-patterns": { $get: mocks.get, $put: mocks.put },
            },
          },
        },
      },
    },
  },
}));

vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function renderSettings(canManage = true) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <ProjectPlaceholderPatternsSettings
          organizationSlug="acme"
          projectId="project_1"
          canManage={canManage}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

const param = { organizationSlug: "acme", projectId: "project_1" };

describe("ProjectPlaceholderPatternsSettings", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("loads the project's patterns and saves a change", async () => {
    mocks.get.mockResolvedValue(jsonResponse({ placeholderPatterns: ["\\[\\[\\w+\\]\\]"] }));
    mocks.put.mockResolvedValue(
      jsonResponse({ placeholderPatterns: ["\\[\\[\\w+\\]\\]", "⟦[A-Z]+\\d+⟧"] }),
    );

    renderSettings();

    const field = await screen.findByLabelText("Patterns");
    expect(field).toHaveValue("\\[\\[\\w+\\]\\]");
    const save = screen.getByRole("button", { name: "Save patterns" });
    expect(save).toBeDisabled();

    await userEvent.type(field, "\n⟦[[A-Z]+\\d+⟧");
    await userEvent.click(save);

    await waitFor(() => {
      expect(mocks.put).toHaveBeenCalledWith({
        param,
        json: { placeholderPatterns: ["\\[\\[\\w+\\]\\]", "⟦[A-Z]+\\d+⟧"] },
      });
    });
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Custom placeholder patterns saved.");
  });

  it("blocks saving invalid patterns", async () => {
    mocks.get.mockResolvedValue(jsonResponse({ placeholderPatterns: [] }));

    renderSettings();

    const field = await screen.findByLabelText("Patterns");
    await userEvent.type(field, "(?<=x)y");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Line 1 uses lookaround or a backreference, which is not supported.",
    );
    expect(screen.getByRole("button", { name: "Save patterns" })).toBeDisabled();
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it("is read only for people who cannot manage the project", async () => {
    mocks.get.mockResolvedValue(jsonResponse({ placeholderPatterns: [":\\w+"] }));

    renderSettings(false);

    const field = await screen.findByLabelText("Patterns");
    expect(field).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: "Save patterns" })).not.toBeInTheDocument();
  });
});
