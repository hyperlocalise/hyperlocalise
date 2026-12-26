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
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcQualitySample, GoSvcQualitySamples } from "@/lib/go-svc/go-svc-job-api";
import {
  ana,
  failedSample,
  germanChoice,
  sampleReviewers,
  waitingSample,
} from "@/packages/qa/checking-samples/sample.fixture";
import type { Sample, SampleString } from "@/packages/qa/checking-samples/sample";

const mocks = vi.hoisted(() => ({
  qualitySamples: vi.fn(),
  startQualitySample: vi.fn(),
  actOnQualitySample: vi.fn(),
  qualitySample: vi.fn(),
  checkSampleString: vi.fn(),
  finishQualitySample: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { job: mocks };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/app-shell/store/use-app-shell-breadcrumb", () => ({
  useAppShellBreadcrumbAppend: () => undefined,
}));

import { QualityCheckPageContent } from "../quality-check/_components/quality-check-page-content";
import { WorkspaceJobQualityCheck } from "./workspace-job-quality-check";

const asAnswered = (
  sample: Sample,
  rest: Partial<GoSvcQualitySample> = {},
): GoSvcQualitySample => ({
  ...sample,
  id: "job_check",
  severityPoints: {},
  dimensionWeights: {},
  checkedJobId: "job_1",
  checkedJobTitle: "app.json",
  canCheck: false,
  canManage: true,
  ...rest,
});
const answer = (rest: Partial<GoSvcQualitySamples>): GoSvcQualitySamples => ({
  samples: [],
  choices: [],
  reviewers: sampleReviewers.slice(),
  translator: ana,
  canManage: true,
  ...rest,
});

function renderInApp(children: ReactNode) {
  render(
    <IntlProvider locale="en" onError={() => undefined}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        {children}
      </QueryClientProvider>
    </IntlProvider>,
  );
}

const renderCard = () =>
  renderInApp(
    <WorkspaceJobQualityCheck
      organizationSlug="acme"
      projectId="project_1"
      jobId="job_1"
      jobName="app.json"
      isOwnPage={false}
      jobQueryKey={["job", "acme", "project_1", "job_1"]}
    />,
  );

const checkHref = "/org/acme/projects/project_1/jobs/job_check/quality-check";

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("WorkspaceJobQualityCheck", () => {
  it("starts a check and names the reviewer's task after the job", async () => {
    mocks.qualitySamples.mockResolvedValueOnce(answer({ choices: [germanChoice] }));
    mocks.qualitySamples.mockResolvedValue(answer({ samples: [asAnswered(waitingSample)] }));
    mocks.startQualitySample.mockResolvedValue(answer({}));
    renderCard();

    await userEvent.click(await screen.findByRole("button", { name: "Check a sample" }));
    await userEvent.click(await screen.findByRole("button", { name: /Reviewer/ }));
    const [reviewer] = sampleReviewers;
    await userEvent.click(await screen.findByRole("option", { name: reviewer!.name }));
    await userEvent.click(screen.getByRole("button", { name: "Create task" }));

    await waitFor(() =>
      expect(mocks.startQualitySample).toHaveBeenCalledWith(
        "acme",
        "job_1",
        expect.objectContaining({
          reviewerUserId: reviewer!.userId,
          title: "Quality check: app.json",
          jobTitle: "app.json",
        }),
      ),
    );
    expect(await screen.findByText("Not started")).toBeVisible();
    // Someone who can't check it has no way to a page that shows them nothing yet.
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("makes a task for the rest and links to the strings of a finished check", async () => {
    mocks.qualitySamples.mockResolvedValue(answer({ samples: [asAnswered(failedSample)] }));
    mocks.actOnQualitySample.mockResolvedValue(undefined);
    renderCard();

    expect(await screen.findByRole("link", { name: "See the strings" })).toHaveAttribute(
      "href",
      checkHref,
    );
    await userEvent.click(screen.getByRole("button", { name: "Review the rest" }));
    expect(mocks.actOnQualitySample).toHaveBeenCalledWith("acme", "job_check", {
      action: "rest",
      title: "Proofread the rest: app.json",
    });
  });

  it("shows nothing when there is nothing to check", async () => {
    mocks.qualitySamples.mockResolvedValue(answer({}));
    renderCard();
    await waitFor(() => expect(mocks.qualitySamples).toHaveBeenCalled());
    expect(screen.queryByText("Quality check")).toBeNull();
  });
});

describe("QualityCheckPageContent", () => {
  const strings: SampleString[] = [
    {
      id: "string_1",
      part: "random",
      source: "Save your work",
      target: "Speichern Sie Ihre Arbeit",
      words: 3,
      estimate: null,
      checked: false,
      errors: [],
    },
  ];
  const renderPage = () =>
    renderInApp(
      <QualityCheckPageContent organizationSlug="acme" projectId="project_1" jobId="job_check" />,
    );

  it("lets the reviewer check, finish and read the result", async () => {
    mocks.qualitySample.mockResolvedValueOnce({
      sample: asAnswered(waitingSample, { canCheck: true }),
      strings,
    });
    mocks.qualitySample.mockResolvedValue({
      sample: asAnswered({ ...failedSample, passed: true, score: 100, errors: {} }),
      strings: strings.map((string) => ({ ...string, checked: true })),
    });
    mocks.checkSampleString.mockResolvedValue(undefined);
    mocks.finishQualitySample.mockResolvedValue(undefined);
    renderPage();

    expect(await screen.findByText("Speichern Sie Ihre Arbeit")).toBeVisible();
    await userEvent.keyboard("{Enter}");
    expect(mocks.checkSampleString).toHaveBeenCalledWith("acme", "job_check", "string_1");
    await userEvent.click(await screen.findByRole("button", { name: "Finish check" }));
    expect(mocks.finishQualitySample).toHaveBeenCalledWith("acme", "job_check");
    expect(await screen.findByRole("link", { name: "Back to the task" })).toHaveAttribute(
      "href",
      "/org/acme/projects/project_1/jobs/job_1",
    );
    expect(screen.getByText("Passed")).toBeVisible();
  });

  it("tells others to wait for the reviewer", async () => {
    mocks.qualitySample.mockResolvedValue({ sample: asAnswered(waitingSample), strings });
    renderPage();
    expect(
      await screen.findByText("The result shows here when the reviewer finishes."),
    ).toBeVisible();
    expect(screen.queryByText("Speichern Sie Ihre Arbeit")).toBeNull();
  });
});
