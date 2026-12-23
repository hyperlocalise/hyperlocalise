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
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ members: vi.fn(), patch: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: false }),
}));
vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          "tms-provider": {
            jobs: { ":encodedJobId": { $patch: mocks.patch } },
            projects: { ":externalProjectId": { members: { $get: mocks.members } } },
          },
        },
      },
    },
  },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { CrowdinJobDueDateField } from "./crowdin-job-due-date-field";
import { CrowdinJobAssigneesField } from "./job-detail-assignee-field";

function renderField(field: ReactNode) {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" messages={{}}>
        {field}
      </IntlProvider>
    </QueryClientProvider>,
  );
}

const SELECTED_IDS = ["12", "34"];
const TASK_NAMES = ["mai", "former-member"];

function renderAssignees() {
  renderField(
    <CrowdinJobAssigneesField
      organizationSlug="acme"
      encodedJobId="ext:crowdin:1:9"
      externalProjectId="1"
      selectedExternalUserIds={SELECTED_IDS}
      fallbackLabels={TASK_NAMES}
      queryKey={["job"]}
    />,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("the assignees of a Crowdin job", () => {
  it("marks an assignee who is no project member instead of hiding them", async () => {
    mocks.members.mockResolvedValue({
      status: 200,
      json: async () => ({
        members: [{ externalUserId: "12", username: "mai", displayName: "Mai Tran", role: null }],
      }),
    });
    renderAssignees();

    await screen.findByRole("button", {
      name: "Assignees: Mai Tran, former-member (unmatched)",
    });
  });

  it("calls nobody unmatched when the members cannot be loaded", async () => {
    mocks.members.mockResolvedValue({ status: 503, json: async () => ({}) });
    renderAssignees();

    const button = await screen.findByRole("button", { name: "Assignees: mai, former-member" });
    await waitFor(() => expect(button).toHaveProperty("disabled", false));
    expect(screen.queryByText(/unmatched/)).toBeNull();
  });
});

describe("the due date of a Crowdin job", () => {
  it("saves a finished date once, and offers no way to remove it", async () => {
    mocks.patch.mockResolvedValue({
      status: 200,
      json: async () => ({ job: { externalDueDate: "2027-03-15T23:59:59.000Z" } }),
    });
    renderField(
      <CrowdinJobDueDateField
        organizationSlug="acme"
        encodedJobId="ext:crowdin:1:9"
        dueDate="2026-12-31T12:00:00.000Z"
        queryKey={["job"]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^Due date / }));
    const input = screen.getByRole("textbox", { name: "Due date" });
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
    const type = (text: string) => {
      fireEvent.input(input, { target: { value: text } });
      fireEvent.keyDown(input, { key: "Enter" });
    };

    type("0202-03-15");
    expect(mocks.patch).not.toHaveBeenCalled();

    type("2027-03-15");
    await waitFor(() => expect(mocks.patch).toHaveBeenCalledTimes(1));
    expect(mocks.patch).toHaveBeenCalledWith({
      param: { organizationSlug: "acme", encodedJobId: "ext:crowdin:1:9" },
      json: { dueDate: new Date("2027-03-15T23:59:59").toISOString() },
    });
  });
});
