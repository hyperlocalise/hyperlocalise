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
import userEvent from "@testing-library/user-event";
import { ProhibitIcon } from "@phosphor-icons/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { JobEventRecord } from "./job-event";

import { buildJobActivity } from "./job-activity";
import { jobEventsFixture, timedOutJobEvents } from "./job-activity.fixture";
import { JobAgentStatusPanel } from "./job-agent-status-panel";
import type { JobStatusAction } from "@/packages/jobs/completing-jobs/job-status-control";

function renderPanel({
  events,
  jobStatus = "running",
  loadFailed = false,
  laterOpenJobCount = 0,
  targetLocales = ["fr-FR", "de-DE"],
  statusActions,
}: {
  events: JobEventRecord[] | null;
  jobStatus?: string;
  loadFailed?: boolean;
  laterOpenJobCount?: number;
  targetLocales?: string[];
  statusActions?: JobStatusAction[];
}) {
  const { container } = render(
    <IntlProvider locale="en" messages={{}}>
      <JobAgentStatusPanel
        jobStatus={jobStatus}
        targetLocales={targetLocales}
        properties={{
          statusLabel: `Job ${jobStatus}`,
          statusActions,
          assignee: { text: "Hyperlocalise agent" },
          dueDate: null,
        }}
        laterOpenJobCount={laterOpenJobCount}
        activity={{
          items: events && buildJobActivity(events, { jobStatus }),
          isPrevious: false,
          loadFailed,
          now: 0,
        }}
      />
    </IntlProvider>,
  );
  const row = (label: string) =>
    screen.getByText(label).closest<HTMLElement>("[data-slot=status-panel-row]")!;
  return { container, row };
}

const translating = jobEventsFixture([
  { type: "job_started", payload: { targetLocales: ["fr-FR", "de-DE", "ja-JP"] } },
  { type: "context_ready", payload: { glossaryTermCount: 12 } },
  { type: "strings_extracted", payload: { stringCount: 340 } },
  { type: "locale_completed", locale: "fr-FR", payload: {} },
  { type: "locale_progress", locale: "de-DE", payload: { translatedCount: 20, totalCount: 340 } },
] as Parameters<typeof jobEventsFixture>[0]);

describe("the status panel of an agent's job", () => {
  it("shows the run, its locales and what the agent loaded while it works", () => {
    const { row } = renderPanel({ events: translating, laterOpenJobCount: 2 });

    expect(row("Hyperlocalise agent").textContent).toContain("Translating");
    expect(row("Job running").dataset.status).toBe("working");
    expect(row("Next step").textContent).toContain("2 tasks");
    expect(row("Languages").textContent).toContain("1 of 3");
    expect(
      within(row("Languages")).getByRole("img", {
        name: "1 done, 0 failed, 1 in progress, 1 waiting",
      }),
    ).toBeTruthy();
    expect(row("Glossary").textContent).toContain("12 terms");
    expect(row("Strings").textContent).toContain("340");
  });

  it("stops looking live when the page cannot refresh", () => {
    const { container } = renderPanel({ events: translating, loadFailed: true });
    expect(container.querySelector("[data-status=working]")).toBeNull();
  });

  it("lists the locales that failed and what is left of them", () => {
    const { row } = renderPanel({ events: timedOutJobEvents, jobStatus: "failed" });

    expect(row("Job failed").dataset.status).toBe("failed");
    expect(row("Languages").dataset.status).toBe("failed");
    expect(within(row("Languages")).getByText("de-DE")).toBeTruthy();
    // The failed one comes first.
    expect(row("Languages").textContent).toMatch(/de-DE.*fr-FR/);
    expect(row("Languages").textContent).toMatch(/strings? left/);
  });

  it("does not show an old run as the current one after a retry", () => {
    const { row } = renderPanel({
      events: [
        ...timedOutJobEvents,
        ...jobEventsFixture([
          { type: "job_retried", workflowRunId: null, actorUserId: "user-1", payload: {} },
        ]),
      ],
      jobStatus: "queued",
    });

    expect(row("Hyperlocalise agent").textContent).toContain("Waiting to start");
    expect(row("Languages").textContent).toContain("0 of 2");
    expect(screen.queryByText("Glossary")).toBeNull();
  });

  it("knows the locales before the first events load", () => {
    const { row } = renderPanel({ events: null });
    expect(row("Languages").textContent).toContain("0 of 2");
  });

  it("keeps a long list of locales short until someone asks for the rest", async () => {
    const targetLocales = ["fr", "de", "ja", "ko", "it", "es", "pt"];
    const { row } = renderPanel({ events: null, targetLocales });
    expect(within(row("Languages")).queryByText("es")).toBeNull();

    await userEvent.click(
      within(row("Languages")).getByRole("button", { name: "2 more languages" }),
    );
    expect(within(row("Languages")).getByText("pt")).toBeTruthy();
  });

  it("changes the status from the status itself", async () => {
    const onSelect = vi.fn();
    renderPanel({
      events: translating,
      statusActions: [{ id: "cancel", icon: ProhibitIcon, label: "Cancel job", onSelect }],
    });
    await userEvent.click(screen.getByRole("button", { name: "Change status: Job running" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Cancel job" }));
    expect(onSelect).toHaveBeenCalledOnce();
  });
});
