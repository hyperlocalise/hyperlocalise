// @vitest-environment happy-dom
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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ listEvents: vi.fn(), retry: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { job: mocks }, loading: false }),
}));

import type { ApiJob } from "../../../jobs/_components/job-row";
import { FailedJobSheet } from "./project-overview-sheets";
import { projectOverviewJobsFixture } from "./project-overview.fixture";

const job: ApiJob = {
  ...projectOverviewJobsFixture[0]!,
  id: "job_1",
  status: "failed",
  externalTargetLocales: null,
  inputPayload: { targetLocales: ["fr-FR", "de-DE", "es-ES"] },
};

function localeEvent(type: "locale_completed" | "locale_failed", locale: string, minute: number) {
  return {
    id: `${type}-${locale}-${minute}`,
    jobId: job.id,
    workflowRunId: "run_1",
    actorUserId: null,
    type,
    locale,
    payload: {},
    createdAt: `2026-12-01T00:0${minute}:00.000Z`,
  };
}

function renderSheet() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <FailedJobSheet
          open
          onOpenChange={vi.fn()}
          organizationSlug="acme"
          projectId="project_1"
          job={job}
          viewOnly={false}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("FailedJobSheet", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.retry.mockResolvedValue({ job });
  });

  it("retries only the languages that did not finish", async () => {
    // German finished in one run and failed in a later one.
    mocks.listEvents.mockResolvedValue({
      events: [
        localeEvent("locale_completed", "fr-FR", 1),
        localeEvent("locale_completed", "de-DE", 1),
        localeEvent("locale_failed", "de-DE", 2),
      ],
    });
    renderSheet();
    await userEvent.click(await screen.findByRole("button", { name: "Retry 2 languages" }));
    await waitFor(() =>
      expect(mocks.retry).toHaveBeenCalledExactlyOnceWith("acme", "job_1", { scope: "remaining" }),
    );
  });

  it("still offers to run the whole job again", async () => {
    mocks.listEvents.mockResolvedValue({ events: [localeEvent("locale_completed", "fr-FR", 1)] });
    renderSheet();
    await screen.findByRole("button", { name: "Retry 2 languages" });
    await userEvent.click(screen.getByRole("button", { name: "Retry job" }));
    await waitFor(() =>
      expect(mocks.retry).toHaveBeenCalledExactlyOnceWith("acme", "job_1", { scope: undefined }),
    );
  });

  it("offers only the whole job when no language finished", async () => {
    mocks.listEvents.mockResolvedValue({ events: [localeEvent("locale_failed", "fr-FR", 1)] });
    renderSheet();
    await waitFor(() => expect(screen.getByRole("button", { name: "Retry job" })).toBeEnabled());
    expect(screen.queryByRole("button", { name: /languages?$/ })).toBeNull();
  });
});
