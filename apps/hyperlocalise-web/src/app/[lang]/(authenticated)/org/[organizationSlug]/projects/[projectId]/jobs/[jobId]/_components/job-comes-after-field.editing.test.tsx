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
import type { ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

const mocks = vi.hoisted(() => ({
  getJob: vi.fn(),
  afterCandidates: vi.fn(),
  setAfter: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      job: {
        get: mocks.getJob,
        afterCandidates: mocks.afterCandidates,
        setAfter: mocks.setAfter,
      },
    },
    loading: false,
  }),
}));
vi.mock("next/link", () => ({
  default: ({ href, ...props }: ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props} />
  ),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess } }));

import { JobComesAfterField } from "./job-comes-after-field";

const JOB_QUERY_KEY = ["job", "acme", "project_1", "job_proofread"] as const;

function renderEditableField(afterJobId: string | null, waiting = false) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(JOB_QUERY_KEY, {
    id: "job_proofread",
    afterJobId,
    status: waiting ? "queued" : "waiting_for_review",
  });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <JobComesAfterField
          organizationSlug="acme"
          projectId="project_1"
          afterJobId={afterJobId}
          waiting={waiting}
          editing={{ jobId: "job_proofread", queryKey: JOB_QUERY_KEY }}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

const frenchTranslation = {
  id: "job_translate_fr",
  kind: "translation",
  status: "waiting_for_review",
  title: "Translate: guide.docx",
  taskStep: "translate",
  targetLocales: ["fr-FR"],
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("JobComesAfterField for a manager", () => {
  it("makes a task with no earlier task wait for an open task of the project", async () => {
    mocks.afterCandidates.mockResolvedValue({ jobs: [frenchTranslation] });
    mocks.setAfter.mockResolvedValue({
      job: { id: "job_proofread", afterJobId: "job_translate_fr", status: "queued" },
    });

    const queryClient = renderEditableField(null);

    expect(screen.getByText("None")).toBeTruthy();
    expect(mocks.getJob).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", { name: /^Choose the task this one comes after (Set|Change)$/ }),
    );
    fireEvent.click(await screen.findByRole("option", { name: /Translate: guide\.docx/ }));

    await waitFor(() =>
      expect(mocks.setAfter).toHaveBeenCalledWith("acme", "job_proofread", {
        afterJobId: "job_translate_fr",
      }),
    );
    expect(mocks.afterCandidates).toHaveBeenCalledWith("acme", "job_proofread");
    await waitFor(() =>
      expect(mocks.toastSuccess).toHaveBeenCalledWith("Updated what this task comes after"),
    );
    expect(queryClient.getQueryData(JOB_QUERY_KEY)).toMatchObject({
      afterJobId: "job_translate_fr",
      status: "queued",
    });
  });

  it("clears the earlier task so the task opens", async () => {
    mocks.getJob.mockResolvedValue({
      job: {
        id: "job_translate_fr",
        projectId: "project_1",
        kind: "translation",
        status: "waiting_for_review",
        inputPayload: { metadata: { title: "Translate: guide.docx" } },
        updatedAt: "2026-11-16T00:00:00.000Z",
      },
    });
    mocks.afterCandidates.mockResolvedValue({ jobs: [frenchTranslation] });
    mocks.setAfter.mockResolvedValue({
      job: { id: "job_proofread", afterJobId: null, status: "waiting_for_review" },
    });

    renderEditableField("job_translate_fr", true);

    expect(await screen.findByRole("link", { name: "Translate: guide.docx" })).toBeTruthy();
    expect(screen.getByText("This task opens when that one is marked done.")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: /^Choose the task this one comes after (Set|Change)$/ }),
    );
    const current = await screen.findByRole("option", { name: /Translate: guide\.docx/ });
    expect(current.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("option", { name: "Does not come after another task" }));

    await waitFor(() =>
      expect(mocks.setAfter).toHaveBeenCalledWith("acme", "job_proofread", { afterJobId: null }),
    );
  });

  it("says why go-svc refused a task that would make a loop", async () => {
    mocks.afterCandidates.mockResolvedValue({ jobs: [frenchTranslation] });
    mocks.setAfter.mockRejectedValue(
      new GoSvcClientError({ code: "after_job_cycle", message: "loop", status: 409 }),
    );

    renderEditableField(null);
    fireEvent.click(
      screen.getByRole("button", { name: /^Choose the task this one comes after (Set|Change)$/ }),
    );
    fireEvent.click(await screen.findByRole("option", { name: /Translate: guide\.docx/ }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Couldn't change what this task comes afterThat task already comes after this one. Pick another task.",
      ),
    );
  });

  it("offers no picker without editing", () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <IntlProvider locale="en" messages={{}}>
          <JobComesAfterField
            organizationSlug="acme"
            projectId="project_1"
            afterJobId={null}
            waiting={false}
          />
        </IntlProvider>
      </QueryClientProvider>,
    );

    expect(screen.getByText("None")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
