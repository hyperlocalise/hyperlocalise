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
import { act, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { JobEventRecord } from "@/lib/job-events/job-events-contract";

import { buildJobActivity } from "./build-job-activity";
import { jobEventsFixture } from "./job-activity.fixture";
import { JobActivityView } from "./job-activity-view";

const start: Parameters<typeof jobEventsFixture>[0] = [
  { type: "job_started", payload: { targetLocales: ["fr-FR", "is-IS"] } },
  { type: "strings_extracted", payload: { stringCount: 10, localeCount: 2 } },
  { type: "locale_progress", locale: "fr-FR", payload: { translatedCount: 4, totalCount: 10 } },
  { type: "locale_progress", locale: "is-IS", payload: { translatedCount: 4, totalCount: 10 } },
];
const translating = jobEventsFixture(start);
const finished = jobEventsFixture([
  ...start,
  { type: "locale_completed", locale: "fr-FR", payload: { fileId: "fr" } },
  { type: "locale_completed", locale: "is-IS", payload: { fileId: "is" } },
]);

function view(events: JobEventRecord[]) {
  return (
    <IntlProvider locale="en" messages={{}}>
      <JobActivityView
        items={buildJobActivity(events, { jobStatus: "running" })}
        createdAt="2026-01-01T00:00:00Z"
        createdByName={null}
        resolveActorName={() => null}
        buildJobHref={() => null}
        loadFailed={false}
        now={0}
      />
    </IntlProvider>
  );
}

const finishes = () => document.querySelectorAll(".agent-hop");

describe("JobActivityView finish line", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("says done in the finished language, then settles", () => {
    const { rerender } = render(view(translating));
    expect(finishes()).toHaveLength(0);

    rerender(view(finished));
    expect(finishes()).toHaveLength(2);
    expect(screen.getByText(/^Fini/)).toHaveAttribute("lang", "fr-FR");
    // No word for Icelandic yet, so the unicorn only hops.
    expect(finishes()[1]!.parentElement!.querySelector("[lang]")).toBeNull();

    act(() => void vi.advanceTimersByTime(3000));
    expect(finishes()).toHaveLength(0);
  });

  it("stays quiet on a page opened after the work was done", () => {
    render(view(finished));

    expect(finishes()).toHaveLength(0);
  });
});

describe("JobActivityView strings left for people", () => {
  const progress = (heldCount?: number) =>
    jobEventsFixture([
      { type: "job_started", payload: { targetLocales: ["fr-FR"] } },
      { type: "strings_extracted", payload: { stringCount: 10, localeCount: 1 } },
      {
        type: "locale_progress",
        locale: "fr-FR",
        payload: { translatedCount: 4, totalCount: 10, ...(heldCount ? { heldCount } : {}) },
      },
    ]);

  it("shows them beside the translated count", () => {
    render(view(progress(6)));
    expect(screen.getByText("4 / 10")).toBeVisible();
    expect(screen.getByText("6 left for people")).toBeVisible();
  });

  it("says nothing when there are none", () => {
    render(view(progress()));
    expect(screen.getByText("4 / 10")).toBeVisible();
    expect(screen.queryByText(/left for people/)).toBeNull();
  });
});
