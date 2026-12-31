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

import { render, screen, within } from "@testing-library/react";
import { toast } from "sonner";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";
import { buildJobActivity } from "../job-activity";
import { JobActivityView } from "../job-activity-view";
import {
  jobEventsFixture,
  timedOutJobEvents,
  failedThenRetriedJobEvents,
  waitingToRetryJobEvents,
  JOB_ACTIVITY_FIXTURE_START,
} from "../job-activity.fixture";
import { timelineEvents } from "./job-run-timeline";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function activity(events: typeof timedOutJobEvents) {
  return (
    <IntlProvider locale="en">
      <JobActivityView
        items={buildJobActivity(events, { jobStatus: "failed" })}
        createdAt={events[0]!.createdAt}
        createdByName="Alex"
        resolveActorName={() => null}
        renderJobLink={() => null}
        loadFailed={false}
        now={Date.parse(events.at(-1)!.createdAt)}
      />
    </IntlProvider>
  );
}

describe("Agent timeline", () => {
  it("keeps progress per locale, selected checkpoints and the last update before a retry", () => {
    const progress = (count: number, locale = "de-DE") => ({
      type: "locale_progress" as const,
      locale,
      payload: { translatedCount: count, totalCount: 84 },
    });
    const steps = jobEventsFixture([
      progress(1),
      progress(2),
      progress(3, "fr-FR"),
      progress(4),
      { type: "locale_retrying", locale: "de-DE", payload: {} },
      progress(5),
    ]);
    expect(timelineEvents(steps, steps[0]!.id)).toEqual([steps[0], ...steps.slice(2)]);
  });
  it("shows a failure with its last progress and retry, copies diagnostics and restores focus", async () => {
    const user = userEvent.setup();
    render(activity(timedOutJobEvents));
    await user.click(screen.getByRole("button", { name: "Show timeline" }));
    const failure = await screen.findByRole("button", { name: /The run failed/ });
    await user.click(failure);
    const details = within(screen.getByRole("region", { name: "Failure details" }));
    expect(details.getByText("None")).toBeVisible();
    expect(details.getByText("timeout")).toBeVisible();
    expect(details.getByText(/37 strings remaining/)).toBeVisible();
    expect(details.getByText(/Last retry/)).toBeVisible();
    await user.click(details.getByRole("button", { name: "Copy diagnostics" }));
    const data = JSON.parse(await navigator.clipboard.readText());
    expect(data.event.id).toBe(timedOutJobEvents.at(-1)!.id);
    expect(data.progress).toMatchObject([{ locale: "de-DE", payload: { translatedCount: 47 } }]);
    expect(data.retries).toMatchObject([{ type: "locale_retrying", locale: "de-DE" }]);
    expect(data.event).not.toHaveProperty("actorUserId");
    await user.click(details.getByRole("button", { name: "Close event details" }));
    expect(failure).toHaveFocus();
    expect(screen.queryByRole("region", { name: "Failure details" })).toBeNull();
  });
  it("keeps the selected event during polling, isolates later attempts and handles clipboard denial", async () => {
    const user = userEvent.setup();
    const { rerender } = render(activity(failedThenRetriedJobEvents.slice(0, 3)));
    await user.click(screen.getByRole("button", { name: "Show timeline" }));
    await user.click(await screen.findByRole("button", { name: /The run failed/ }));
    rerender(activity(failedThenRetriedJobEvents));
    const details = within(screen.getByRole("region", { name: "Failure details" }));
    expect(details.getByText("run-1")).toBeVisible();
    expect(details.queryByText("run-2")).toBeNull();
    const write = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockRejectedValueOnce(new Error("denied"));
    await user.click(details.getByRole("button", { name: "Copy diagnostics" }));
    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/^Couldn't copy/)),
    );
    write.mockRestore();
    await user.click(screen.getByRole("button", { name: /Run timeline/ }));
    expect(screen.queryByRole("region", { name: "Failure details" })).toBeNull();
  });

  it("keeps an inspected event open after polling drops it from the response", async () => {
    const user = userEvent.setup();
    const { rerender } = render(activity(timedOutJobEvents));
    await user.click(screen.getByRole("button", { name: "Show timeline" }));
    await user.click(await screen.findByRole("button", { name: /Guidelines and glossary/ }));
    rerender(activity(timedOutJobEvents.slice(6)));
    const panel = within(screen.getByRole("region", { name: "Translation context" }));
    expect(panel.getByText("Checkout terminology")).toBeVisible();
    await user.click(panel.getByRole("button", { name: "Close event details" }));
    expect(screen.queryByRole("region", { name: "Translation context" })).toBeNull();
  });
  it("uses unfinished locales for a failure that names none", async () => {
    const user = userEvent.setup();
    render(
      activity(
        jobEventsFixture([
          { type: "job_started", payload: { targetLocales: ["fr-FR"] } },
          { type: "locale_retrying", locale: "fr-FR", payload: {} },
          {
            type: "job_failed",
            payload: { code: "file_translation_failed", failedLocales: [], followUpJobId: null },
          },
        ]),
      ),
    );
    await user.click(screen.getByRole("button", { name: "Show timeline" }));
    await user.click(await screen.findByRole("button", { name: /The run failed/ }));
    const details = within(screen.getByRole("region", { name: "Failure details" }));
    expect(details.getByText(/Last retry/)).toBeVisible();
    await user.click(details.getByRole("button", { name: "Copy diagnostics" }));
    const data = JSON.parse(await navigator.clipboard.readText());
    expect(data.retries).toMatchObject([{ type: "locale_retrying", locale: "fr-FR" }]);
  });
  it("shows why a language waits, when it goes on, and what became of the retry", async () => {
    const user = userEvent.setup();
    const at = (minutes: number, events = waitingToRetryJobEvents) => (
      <IntlProvider locale="en">
        <JobActivityView
          items={buildJobActivity(events, { jobStatus: "running" })}
          createdAt={events[0]!.createdAt}
          createdByName="Alex"
          resolveActorName={() => null}
          renderJobLink={() => null}
          loadFailed={false}
          now={JOB_ACTIVITY_FIXTURE_START + minutes * 60_000}
        />
      </IntlProvider>
    );
    const { rerender } = render(at(3));
    expect(
      screen.getByText("The AI provider is busy. Attempt 2 of 3 starts in 9 minutes."),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Show timeline" }));
    expect(await screen.findByText(/^Waiting to retry/)).toBeVisible();
    expect(screen.getByText("Attempt 2 of 3 · The AI provider is busy.")).toBeVisible();

    rerender(at(13));
    expect(screen.queryByText(/starts/)).toBeNull();

    const progress = waitingToRetryJobEvents.at(-1)!;
    const later = {
      ...progress,
      id: "event-later",
      createdAt: new Date(JOB_ACTIVITY_FIXTURE_START + 13 * 60_000).toISOString(),
    } as typeof progress;
    rerender(at(14, [...waitingToRetryJobEvents, later]));
    expect(screen.getByText(/^Retried/)).toHaveTextContent("German (Germany)");
  });
  it.each([
    { cancelledAt: 5, title: "Stopped before retrying" },
    { cancelledAt: 13, title: "Retried" },
  ])("says '$title' for a job cancelled after $cancelledAt minutes", async (scenario) => {
    const user = userEvent.setup();
    const [cancelled] = jobEventsFixture([
      { type: "job_cancelled", payload: {}, workflowRunId: null },
    ]);
    const events = [
      ...waitingToRetryJobEvents,
      {
        ...cancelled!,
        id: "event-cancelled",
        createdAt: new Date(
          JOB_ACTIVITY_FIXTURE_START + scenario.cancelledAt * 60_000,
        ).toISOString(),
      },
    ];
    render(
      <IntlProvider locale="en">
        <JobActivityView
          items={buildJobActivity(events, { jobStatus: "cancelled" })}
          createdAt={events[0]!.createdAt}
          createdByName="Alex"
          resolveActorName={() => null}
          renderJobLink={() => null}
          loadFailed={false}
          now={JOB_ACTIVITY_FIXTURE_START + 60 * 60_000}
        />
      </IntlProvider>,
    );
    await user.click(screen.getByRole("button", { name: "Show timeline" }));
    expect(await screen.findByText(scenario.title)).toBeVisible();
  });
  it.each([
    { failedAt: 5, retries: 0 },
    { failedAt: 13, retries: 1 },
  ])("lists $retries retries for a job that failed after $failedAt minutes", async (scenario) => {
    const user = userEvent.setup();
    const [failure] = jobEventsFixture([
      {
        type: "job_failed",
        payload: { code: "timeout", failedLocales: ["de-DE"], followUpJobId: null },
      },
    ]);
    const events = [
      ...waitingToRetryJobEvents,
      {
        ...failure!,
        id: "event-failed",
        createdAt: new Date(JOB_ACTIVITY_FIXTURE_START + scenario.failedAt * 60_000).toISOString(),
      },
    ];
    render(activity(events));
    await user.click(screen.getByRole("button", { name: "Show timeline" }));
    await user.click(await screen.findByRole("button", { name: /The run failed/ }));
    const details = within(screen.getByRole("region", { name: "Failure details" }));
    // The last progress stays either way.
    expect(details.getByText(/200 of 340/)).toBeVisible();
    expect(details.queryAllByText(/Last retry/)).toHaveLength(scenario.retries);
  });
  it("says why a locale's strings failed", async () => {
    const user = userEvent.setup();
    const failure = {
      cause: "model_rate_limited",
      failureCounts: { content_filtered: 1, model_rate_limited: 2 },
    };
    render(
      activity(
        jobEventsFixture([
          { type: "job_started", payload: { targetLocales: ["fr-FR"] } },
          { type: "locale_failed", locale: "fr-FR", payload: failure },
          {
            type: "job_failed",
            payload: {
              code: "file_translation_failed",
              failedLocales: ["fr-FR"],
              followUpJobId: null,
              ...failure,
            },
          },
        ]),
      ),
    );
    // The run's own summary names the cause, not the general code.
    expect(screen.getByText(/The AI provider was too busy/)).toBeVisible();
    expect(screen.queryByText(/The translation model returned an error/)).toBeNull();

    await user.click(screen.getByRole("button", { name: "Show timeline" }));
    await user.click(
      await screen.findByRole("button", {
        name: /Couldn't translate French.*3 strings failed · The AI provider was too busy/,
      }),
    );
    const details = within(screen.getByRole("region", { name: "Failure details" }));
    expect(details.getByText("model_rate_limited")).toBeVisible();
    const reasons = details.getAllByRole("listitem");
    expect(reasons[0]?.textContent).toMatch(/^2 strings failed · The AI provider was too busy/);
    expect(reasons[1]?.textContent).toMatch(/^1 string failed · The AI provider's content filter/);
  });
  it("keeps the failure reason next to the progress of the one unfinished locale", () => {
    render(activity(timedOutJobEvents));
    expect(
      screen.getByText(/timed out\. Retrying usually works\. 1 of 2 languages saved/),
    ).toBeVisible();
  });

  it("groups guideline events and keeps their titles and retrieval counts inspectable", async () => {
    const user = userEvent.setup();
    render(activity(timedOutJobEvents));
    await user.click(screen.getByRole("button", { name: "Show timeline" }));
    await user.click(await screen.findByRole("button", { name: /Guidelines and glossary/ }));
    const panel = within(screen.getByRole("region", { name: "Translation context" }));
    expect(panel.getByText("Checkout terminology")).toBeVisible();
    expect(panel.getByText(/3 search passages/)).toBeVisible();
    expect(panel.getByText("Loaded 4 glossary terms")).toBeVisible();
  });
  it("switches from the grouped reuse payload to a clean progress inspector", async () => {
    const user = userEvent.setup();
    render(activity(timedOutJobEvents));
    await user.click(screen.getByRole("button", { name: "Show timeline" }));
    await user.click(await screen.findByRole("button", { name: /Reused 30 translations/ }));
    const reuse = within(screen.getByRole("region", { name: "Event details" }));
    expect(reuse.getByText(/Reused 18 existing translations/)).toBeVisible();
    expect(reuse.getByText(/Reused 12 existing translations/)).toBeVisible();
    await user.click(reuse.getByText("Event payload"));
    await user.click(screen.getByRole("button", { name: /47 of 84 strings translated/ }));
    expect(screen.getByText("Event payload").closest("details")).not.toHaveAttribute("open");
    expect(screen.getByText("locale_progress")).toBeVisible();
  });
  it("does not invent a run start or workflow ID for truncated history", async () => {
    const user = userEvent.setup();
    render(
      activity(
        jobEventsFixture([
          { type: "locale_failed", locale: "fr-FR", workflowRunId: null, payload: {} },
        ]),
      ),
    );
    await user.click(screen.getByRole("button", { name: "Show timeline" }));
    expect(screen.getByText("Run start not recorded")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /translate French/ }));
    expect(screen.getByText("Not recorded")).toBeVisible();
  });
});
