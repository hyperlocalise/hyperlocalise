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

import { render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import type { JobFailureDetails } from "@/lib/projects/jobs/job-failure-details";

import { buildJobActivity } from "./build-job-activity";
import { timedOutJobEvents } from "./job-activity.fixture";
import { JobActivityView } from "./job-activity-view";
import { JobFailureNotice } from "./job-failure-notice";

const details: JobFailureDetails = {
  reason: null,
  failedLocales: ["de-DE"],
  followUpJobId: null,
  code: "timeout",
  cause: null,
};
const REASON = /took too long/;

function renderWithIntl(children: React.ReactNode) {
  render(
    <IntlProvider locale="en" messages={{}}>
      {children}
    </IntlProvider>,
  );
}

function feed(explainedRunId: string | null) {
  const items = buildJobActivity(timedOutJobEvents, { jobStatus: "failed" });
  return (
    <JobActivityView
      items={items}
      explainedRunId={explainedRunId}
      createdAt="2026-10-14T00:58:00.000Z"
      createdByName={null}
      resolveActorName={() => null}
      buildJobHref={() => null}
      loadFailed={false}
      now={0}
    />
  );
}

describe("the notice on a failed job", () => {
  it("gives the reason, the locales and the code when nothing else on the page does", () => {
    renderWithIntl(<JobFailureNotice details={details} variant="failed" />);
    expect(screen.getByText(REASON)).toBeTruthy();
    expect(screen.getByText(/German \(Germany\)/)).toBeTruthy();
    expect(screen.getByText("Technical details")).toBeTruthy();
  });

  it("leaves the locales and the code to the failed run", () => {
    renderWithIntl(<JobFailureNotice details={details} variant="failed" showDetails={false} />);
    expect(screen.queryByText(/German \(Germany\)/)).toBeNull();
    expect(screen.queryByText("Technical details")).toBeNull();
  });

  it("doesn't ask for a reason on a partly finished job", () => {
    renderWithIntl(<JobFailureNotice details={{ ...details, code: null }} variant="partial" />);
    expect(screen.getByText("Some locales still need translation")).toBeTruthy();
    expect(screen.queryByText(/No reason was recorded/)).toBeNull();
  });

  it("is the only place that gives the reason of the run it explains", () => {
    renderWithIntl(
      <>
        <JobFailureNotice details={details} variant="failed" showDetails={false} />
        {feed("run-1")}
      </>,
    );
    expect(screen.getAllByText(REASON)).toHaveLength(1);
  });

  it("leaves the reason on a failed run without a notice", () => {
    renderWithIntl(feed(null));
    expect(screen.getByText(REASON)).toBeTruthy();
  });
});
