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
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { SavedViewRecord } from "@/lib/go-svc/go-svc-saved-view-api";

import { ReportsPage } from "./reports-page";
import { reportsResponseBodies, type ReportsApiCall } from "./reports.fixture";
import {
  createReportsSettings,
  reportsMembers,
  reportsTasks,
} from "@/packages/reports/filtering-reports/report-settings.fixture";
import {
  createReportsWordCounts,
  createReportsWordSeries,
  reportsAiUsage,
  reportsBandSeries,
  reportsCosts,
  reportsWordCountSeries,
  type WordCountSeries,
} from "@/packages/reports/reading-reports/reports.fixture";
import { reportsCostEstimate } from "@/packages/reports/pricing-work/pricing-work.fixture";

const mocks = vi.hoisted(() => ({
  search: "",
  calls: [] as ReportsApiCall[],
  bodies: {} as Record<string, unknown>,
  statuses: {} as Record<string, number>,
  holds: {} as Record<string, Promise<void>>,
  savedViews: [] as SavedViewRecord[],
  account: null as { isLoading: boolean; preferences: { weekStart: string } } | null,
}));

const PATHNAME = "/en/org/acme/reports";

/**
 * The address as Next keeps it: the router's navigations land a moment later, as they do in
 * the app, while the browser's own `history.replaceState` changes it at once; both re-render
 * what reads `useSearchParams`.
 */
const address = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let search = "";
  const set = (href: string) => {
    search = new URL(href, "http://localhost").search.replace(/^\?/, "");
    for (const listener of listeners) listener();
  };
  return {
    get: () => search,
    set,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
});

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useRouter: () => ({
      replace: (href: string) => setTimeout(() => address.set(href), 30),
    }),
    usePathname: () => PATHNAME,
    useSearchParams: () =>
      new URLSearchParams(useSyncExternalStore(address.subscribe, address.get, address.get)),
  };
});

const replaceState = window.history.replaceState.bind(window.history);
window.history.replaceState = (data, unused, url) => {
  replaceState(data, unused, url);
  if (url) address.set(String(url));
};

/** The address the page ends up on. */
function currentHref() {
  const search = address.get();
  return search ? `${PATHNAME}?${search}` : PATHNAME;
}

vi.mock("@/lib/go-svc/use-go-svc-client", async () => ({
  useGoSvcClient: (await import("./reports.fixture")).reportsGoSvcClient(mocks),
}));

vi.mock("@/components/user-preferences/user-preferences-provider", () => ({
  useOptionalUserPreferences: () => mocks.account,
}));

function renderPage(projectId?: string) {
  replaceState(null, "", mocks.search ? `${PATHNAME}?${mocks.search}` : PATHNAME);
  address.set(mocks.search ? `${PATHNAME}?${mocks.search}` : PATHNAME);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <ReportsPage organizationSlug="acme" projectId={projectId} />
      </QueryClientProvider>
    </IntlProvider>,
  );
  return { ...view, queryClient };
}

const callsTo = (endpoint: string) => mocks.calls.filter((call) => call.endpoint === endpoint);
const filterLabels = () =>
  Array.from(document.querySelectorAll("[data-slot=field-label]")).map(
    (label) => label.textContent,
  );

beforeEach(() => {
  mocks.search = "";
  mocks.calls.length = 0;
  mocks.bodies = reportsResponseBodies();
  mocks.statuses = {};
  mocks.holds = {};
  mocks.savedViews = [];
  mocks.account = null;
});

/** Finds a filter's chip, which shows the filter's name and its value as two parts. */
const filterChip = (label: string, value: string) => (_: string, element: Element | null) =>
  element?.tagName === "SPAN" && element.textContent === `${label}${value}`;

/** The button of an active filter, which holds its field and value. */
const activeFilter = (label: string, value: string) => ({
  name: `${label}: ${value}. Change`,
});

/** Opens a field of the Filter menu. */
async function openFilterField(name: string) {
  if (screen.queryAllByRole("menuitem").length === 0) {
    // The first is the toolbar's own; the row of active filters has one too.
    const [button] = await screen.findAllByRole("button", { name: /^Filter( \d+)?$/ });
    await userEvent.click(button!);
  }
  await userEvent.click(await screen.findByRole("menuitem", { name: new RegExp(`^${name}`) }));
}

async function chooseFilter(field: string, value: string) {
  await openFilterField(field);
  await userEvent.click(await screen.findByRole("menuitemradio", { name: value }));
}

describe("Reports page", () => {
  it("opens a saved view of another report, and drops the filters that were on", async () => {
    mocks.search = "tab=costs&language=de-DE&range=90";
    mocks.savedViews = [
      {
        id: "view_1",
        list: "reports",
        projectId: null,
        name: "French words",
        description: "",
        icon: null,
        state: { tab: "words", range: "last_month", language: "fr-FR" },
        createdAt: "2026-12-24T00:00:00Z",
        updatedAt: "2026-12-24T00:00:00Z",
      },
    ];
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "French words" }));
    await waitFor(() =>
      expect(currentHref()).toBe("/en/org/acme/reports?tab=words&range=last_month&language=fr-FR"),
    );
    expect(await screen.findByRole("table", { name: "Word counts" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "French words", pressed: true })).toBeInTheDocument();
  });

  it("offers the open report by email, except an estimate or to roles that see no costs", async () => {
    const { unmount } = renderPage();
    const button = { name: "Email this report" };
    expect(await screen.findByRole("button", button)).toBeInTheDocument();
    unmount();

    mocks.search = "tab=estimate";
    const estimate = renderPage();
    await screen.findByRole("radio", { name: "Cost estimate" });
    expect(screen.queryByRole("button", button)).not.toBeInTheDocument();
    estimate.unmount();

    mocks.search = "";
    mocks.bodies = reportsResponseBodies(
      createReportsSettings({ financial: false, canManage: false }),
    );
    renderPage();
    await screen.findByRole("radio", { name: "Time" });
    expect(screen.queryByRole("button", button)).not.toBeInTheDocument();
  });

  it("shows every tab to roles that see costs, and the period's headline numbers", async () => {
    renderPage();
    expect(await screen.findByText("48,210")).toBeInTheDocument();
    // Reports sit in four groups; Overview holds one report, so it has no tabs of its own.
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Overview",
      "Output",
      "People",
      "Money",
    ]);
    // AI usage has its own tab now: the Activity tab reads none.
    expect(callsTo("ai-usage")).toEqual([]);
    expect(screen.getByText("Recording since Mar 3, 2026")).toBeInTheDocument();
    // Activity changes are sentences against the previous 28 days.
    expect(screen.getByText("+12% vs previous 28 days")).toBeInTheDocument();
    expect(screen.getAllByText(/points vs previous 28 days/).length).toBeGreaterThan(0);
    // Time on each step: logged time by what each task is for, then task runs and their
    // stages (the count on the runs' own row only), then workflow steps.
    const stepTimes = screen.getByRole("table", { name: "Time on each step" });
    const rows = within(stepTimes)
      .getAllByRole("row")
      .slice(1)
      .map((row) => Array.from(row.querySelectorAll("td"), (cell) => cell.textContent));
    expect(rows.slice(0, 9)).toEqual([
      ["Translate (logged)", "41 h 30 m", "5 people"],
      ["Post-edit (logged)", "15 h 00 m", "2 people"],
      ["Proofread (logged)", "8 h 00 m", "3 people"],
      ["Translation task runs", "6 h 12 m", "212 runs"],
      ["Task runs: Preparing", "0 h 30 m", ""],
      ["Task runs: Reusing memory", "0 h 05 m", ""],
      ["Task runs: Translating", "5 h 00 m", ""],
      ["Task runs: Finishing", "0 h 25 m", ""],
      ["Task runs: Other", "0 h 12 m", ""],
    ]);
    expect(rows[9]?.[0]).toMatch(/^Workflow: /);
  });

  it("shows each task's step beside the step its time is costed as", async () => {
    mocks.search = "tab=time";
    renderPage();
    const table = await screen.findByRole("table", { name: "Time logged by task" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Task", "Task step", "Costed as", "Language", "Time logged", "People"]);
    const cells = Array.from(
      within(table).getAllByRole("row")[1]!.querySelectorAll("td"),
      (cell) => cell.textContent,
    );
    expect(cells.slice(0, 3)).toEqual(["Release 4.2 strings", "Translate", "Translation"]);
  });

  it("ends on the last tab chosen when tabs are switched faster than the address updates", async () => {
    renderPage();
    await screen.findByText("48,210");
    // People, then straight back to Overview before the first change has reached the address.
    await userEvent.click(screen.getByRole("tab", { name: "People" }));
    await userEvent.click(screen.getByRole("tab", { name: "Overview" }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
    expect(currentHref()).toBe(PATHNAME);
  });

  it("picks dates from one button: a ready-made range, two days on the calendar, or typed", async () => {
    renderPage();
    const dates = await screen.findByRole("button", {
      name: /^Dates Last 28 days · Sep 24\s–\sOct 21, 2026$/,
    });
    await userEvent.click(dates);
    await userEvent.click(await screen.findByRole("button", { name: "This month" }));
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?range=month`));
    expect(
      screen.getByRole("button", { name: /^Dates This month · Oct 1\s–\s21, 2026$/ }),
    ).toBeInTheDocument();

    // The first day, then the last, on the calendar.
    await userEvent.click(screen.getByRole("button", { name: /^Dates This month/ }));
    const october = screen.getAllByRole("grid")[1]!;
    // Each day is named in full for screen readers, in the page's language.
    await userEvent.click(
      within(october).getByRole("gridcell", { name: "Monday, October 5, 2026" }),
    );
    expect(screen.getByText("Now choose the last day.")).toBeInTheDocument();
    await userEvent.click(
      within(october).getByRole("gridcell", { name: "Monday, October 12, 2026" }),
    );
    await waitFor(() =>
      expect(currentHref()).toBe(`${PATHNAME}?range=custom&from=2026-10-05&to=2026-10-12`),
    );
    // Days after today cannot be chosen.
    await userEvent.click(screen.getByRole("button", { name: /^Dates Oct 5\s–\s12, 2026$/ }));
    expect(
      within(screen.getAllByRole("grid")[1]!).getByRole("gridcell", {
        name: "Thursday, October 22, 2026",
      }),
    ).toHaveAttribute("aria-disabled", "true");

    // A typed day keeps the other end.
    fireEvent.input(screen.getByLabelText("From"), { target: { value: "10/1/2026" } });
    // Applied when the field is left, not on each change made while typing.
    expect(currentHref()).toBe(`${PATHNAME}?range=custom&from=2026-10-05&to=2026-10-12`);
    fireEvent.blur(screen.getByLabelText("From"));
    await waitFor(() =>
      expect(currentHref()).toBe(`${PATHNAME}?range=custom&from=2026-10-01&to=2026-10-12`),
    );
  });

  it("lists each person's finished work, edits, time and pay on the Contributors tab", async () => {
    mocks.search = "tab=contributors&step=review&unit=characters";
    renderPage();
    const table = await screen.findByRole("table", { name: "Work by person" });
    const rows = within(table).getAllByRole("row");
    // Initials stand in for the pictures nobody has here.
    expect(rows.map((row) => row.textContent)).toEqual([
      "PersonLanguagesFinishedKept unchangedHeavily editedTime loggedPaid",
      "MPMina Park🇩🇪de-DEGerman (Germany)🇯🇵ja-JPJapanese (Japan)6,2002,1001,1004 h 00 m$512.40",
      "TWTom Weber🇩🇪de-DEGerman (Germany)1,40004001 h 30 m$168.00",
    ]);
    expect(screen.getByText("Paid for people's work")).toBeInTheDocument();
    expect(screen.getByText("3 strings have no rate")).toBeInTheDocument();
    const bands = screen.getByRole("table", { name: "Finished work by post-edit band" });
    expect(
      within(bands)
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent),
    ).toEqual([
      "Unchanged (100%)2,10028%",
      "Moderate edit (85–94%)3,00039%",
      "Heavy edit (50–74%)1,10014%",
      "Rewritten (under 50%)4005%",
      "No text given1,00013%",
    ]);
    // The page's filters reach the read.
    expect(callsTo("contributors").at(-1)?.args.query).toMatchObject({
      step: "review",
      unit: "characters",
    });
  });

  it("opens Contributors on work at every step, and says when it is narrowed to translation", async () => {
    mocks.search = "tab=contributors";
    renderPage();
    await screen.findByRole("table", { name: "Work by person" });
    expect(callsTo("contributors").at(-1)?.args.query).not.toHaveProperty("step");
    expect(filterLabels()).toEqual(["Dates"]);

    await chooseFilter("Step", "Translation");
    expect(
      await screen.findByRole("button", activeFilter("Step", "Translation")),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(callsTo("contributors").at(-1)?.args.query).toMatchObject({ step: "translation" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Remove Step filter" }));
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=contributors`));
  });

  it("says which step Word counts shows, and switches it", async () => {
    mocks.search = "tab=words";
    renderPage();
    await waitFor(() =>
      expect(callsTo("words").at(-1)?.args.query).toMatchObject({ step: "translation" }),
    );
    const steps = within(screen.getByRole("radiogroup", { name: "Step" }));
    expect(steps.getByRole("radio", { name: "Translation" })).toBeChecked();
    await userEvent.click(steps.getByRole("radio", { name: "Review" }));
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=words&step=review`));
    await userEvent.click(steps.getByRole("radio", { name: "Translation" }));
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=words`));
  });

  it("shows other roles their own row on the Contributors tab, without pay", async () => {
    mocks.bodies = reportsResponseBodies(
      createReportsSettings({ financial: false, canManage: false }),
    );
    mocks.search = "tab=contributors";
    renderPage();
    const table = await screen.findByRole("table", { name: "Work by person" });
    expect(within(table).queryByText("Paid")).not.toBeInTheDocument();
    expect(within(table).getByText("Mina Park")).toBeInTheDocument();
    expect(within(table).queryByText("Tom Weber")).not.toBeInTheDocument();
    expect(screen.getByText("You see only your own work.")).toBeInTheDocument();
  });

  it("shows other roles only their own time, even when the URL asks for another tab", async () => {
    mocks.bodies = reportsResponseBodies(
      createReportsSettings({ financial: false, canManage: false }),
    );
    mocks.search = "tab=costs";
    renderPage();
    // One group, so no group tabs: its reports show as view pills.
    expect(await screen.findByRole("radio", { name: "Time" })).toBeChecked();
    expect(screen.queryAllByRole("tab")).toEqual([]);
    expect(screen.getAllByRole("radio").map((pill) => pill.textContent)).toEqual([
      "Time",
      "Contributors",
    ]);
    expect(await screen.findByRole("button", { name: "Log time" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "You see the time you logged and the work you finished. The other reports are for admins and localization managers.",
      ),
    ).toBeInTheDocument();
    // No automated time card: the member's time body has none.
    expect(screen.queryByText("Automated step run time")).not.toBeInTheDocument();
    for (const endpoint of [
      "activity",
      "words",
      "step-times",
      "ai-usage",
      "costs",
      "cost-estimate",
      "budgets",
      "rate-cards",
    ])
      expect(callsTo(endpoint)).toEqual([]);
  });

  it.each([
    {
      who: "People",
      search: "tab=contributors",
      financial: true,
      from: "Contributors",
      to: "Time",
    },
    { who: "Money", search: "tab=costs", financial: true, from: "Costs", to: "Cost estimate" },
    { who: "a member", search: "tab=time", financial: false, from: "Time", to: "Contributors" },
  ])("moves between the reports of $who with the keyboard", async (each) => {
    mocks.search = each.search;
    mocks.bodies = reportsResponseBodies(
      createReportsSettings({ financial: each.financial, canManage: each.financial }),
    );
    renderPage();
    const views = await screen.findByRole("radiogroup", { name: "View" });
    const view = (name: string) => within(views).getByRole("radio", { name });
    // One stop for the whole group, on the open report.
    expect(
      within(views)
        .getAllByRole("radio")
        .filter((radio) => radio.tabIndex === 0),
    ).toEqual([view(each.from)]);
    act(() => view(each.from).focus());
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(view(each.to)).toBeChecked());
    const tab = { Time: "time", "Cost estimate": "estimate", Contributors: "contributors" }[
      each.to
    ];
    await waitFor(() => expect(currentHref()).toContain(`tab=${tab}`));
    expect(view(each.to)).toHaveFocus();
    await userEvent.tab();
    expect(views).not.toContainElement(document.activeElement as HTMLElement);
    await userEvent.tab({ shift: true });
    expect(view(each.to)).toHaveFocus();
  });

  it("moves focus to the next filter when one is removed, and to the menu after the last", async () => {
    mocks.search = "tab=words&project=project_web&language=de-DE&task=job_release";
    renderPage();
    const remove = (name: string) => screen.findByRole("button", { name: `Remove ${name} filter` });
    await userEvent.click(await remove("Project"));
    // Another project's task goes with the project.
    await waitFor(async () => expect(await remove("Language")).toHaveFocus());
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=words`));
    expect(screen.getByRole("button", { name: "Filter" })).toHaveFocus();
  });

  it("filters Contributors by a member, shown by name", async () => {
    mocks.search = "tab=contributors";
    renderPage();
    await chooseFilter("Person", "Mina Park");
    expect(
      await screen.findByRole("button", activeFilter("Person", "Mina Park")),
    ).toBeInTheDocument();
    await waitFor(() => expect(currentHref()).toContain(`person=${reportsMembers[0]!.userId}`));
    await userEvent.click(screen.getByRole("button", { name: "Remove Person filter" }));
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=contributors`));
  });

  it("shows only the filters the open tab uses", async () => {
    mocks.search = "tab=estimate";
    const { unmount } = renderPage();
    expect(await screen.findByText("Choose tasks to estimate")).toBeInTheDocument();
    expect(filterLabels()).toEqual(["Tasks"]);
    expect(screen.getByRole("button", { name: "Manage rates" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect((await screen.findAllByRole("menuitem")).map((item) => item.textContent)).toEqual([
      "Project",
      "Language",
      expect.stringContaining("Rate card"),
    ]);
    // No tasks chosen, so nothing is estimated.
    expect(callsTo("cost-estimate")).toEqual([]);
    unmount();

    mocks.search = "tab=budgets";
    renderPage();
    expect(await screen.findByText("Web app")).toBeInTheDocument();
    expect(filterLabels()).toEqual([]);
    expect(screen.getByRole("button", { name: "Filter" })).toBeInTheDocument();
  });

  it("reads the tab and filters from the URL and writes changes back", async () => {
    mocks.search = "tab=words&range=7&unit=characters&group=task";
    renderPage();
    await waitFor(() => expect(callsTo("words")).toHaveLength(1));
    expect(callsTo("words")[0].args.query).toMatchObject({
      from: "2026-10-15",
      to: "2026-10-21",
      unit: "characters",
      groupBy: "task",
      mode: "arrived",
      page: "1",
    });
    await userEvent.click(screen.getByRole("radio", { name: "Strings" }));
    await waitFor(() =>
      expect(currentHref()).toBe("/en/org/acme/reports?tab=words&range=7&unit=strings&group=task"),
    );
    // A group opens on its first report.
    await userEvent.click(screen.getByRole("tab", { name: "People" }));
    await waitFor(() =>
      expect(currentHref()).toBe(
        "/en/org/acme/reports?tab=contributors&range=7&unit=strings&group=task",
      ),
    );
    await userEvent.click(await screen.findByRole("radio", { name: "Time" }));
    await waitFor(() =>
      expect(currentHref()).toBe("/en/org/acme/reports?tab=time&range=7&unit=strings&group=task"),
    );
  });

  it.each([
    { weekStart: "auto", asked: undefined, first: "Monday" },
    { weekStart: "saturday", asked: "saturday", first: "Saturday" },
  ])("counts weeks from the day chosen in Preferences: $weekStart", async (each) => {
    mocks.account = { isLoading: false, preferences: { weekStart: each.weekStart } };
    mocks.search = "tab=words&per=week&group=week";
    renderPage();
    await screen.findByRole("region", { name: "Volume over time" });
    for (const endpoint of ["words", "word-series"]) {
      const [call] = callsTo(endpoint);
      expect(call?.args.query?.weekStart).toBe(each.asked);
    }
    // The calendar of the dates filter shows the same weeks.
    await userEvent.click(screen.getByRole("button", { name: /^Dates/ }));
    const [month] = await screen.findAllByRole("grid");
    expect(within(month!).getAllByRole("columnheader")[0]).toHaveAccessibleName(each.first);
  });

  it("reads no report before it knows the day weeks start on", async () => {
    mocks.account = { isLoading: true, preferences: { weekStart: "auto" } };
    mocks.search = "tab=words";
    renderPage();
    await waitFor(() => expect(callsTo("settings")).toHaveLength(1));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(callsTo("words")).toHaveLength(0);
  });

  it("charts volume over time for every grouping, split and per bar as chosen", async () => {
    mocks.search = "tab=words&per=week";
    renderPage();
    const section = await screen.findByRole("region", { name: "Volume over time" });
    expect(
      (await within(section).findAllByText(/^(Help centre|Web app|Other)$/)).map(
        (name) => name.textContent,
      ),
    ).toEqual(["Help centre", "Web app"]);
    // Two projects, so nothing is folded into Other; the first week starts on 21 September,
    // before the period's 24th.
    expect(section).toHaveTextContent(
      "Words that arrived. Weeks start on Monday, UTC. A bar at either end counts only the days within these dates.",
    );
    expect(within(section).getByRole("slider")).toHaveAccessibleName(
      "Words from Sep 24 to Oct 21, 58,290 in all: Help centre: 39,870 and Web app: 18,420",
    );
    const checked = (name: string) =>
      within(section).getByRole("radio", { name }).getAttribute("aria-checked");
    expect([checked("Project"), checked("Week")]).toEqual(["true", "true"]);
    expect(callsTo("word-series")[0].args.query).toMatchObject({
      split: "project",
      mode: "arrived",
      per: "week",
    });

    // Split by match band: the tiers' own names, and the table is not read again.
    mocks.bodies = {
      ...mocks.bodies,
      "word-series": { wordSeries: createReportsWordSeries(reportsBandSeries) },
    };
    await userEvent.click(within(section).getByRole("radio", { name: "Match band" }));
    await waitFor(() => expect(section).toHaveTextContent("100% and repetitions"));
    expect(section).toHaveTextContent("75–94%");
    expect(section).toHaveTextContent("New and not matched");
    expect(section).not.toHaveTextContent("The five largest");
    expect(callsTo("word-series").at(-1)?.args.query).toMatchObject({ split: "band" });
    expect(callsTo("words")).toHaveLength(1);

    await userEvent.click(within(section).getByRole("radio", { name: "Month" }));
    expect(checked("Month")).toBe("true");
    await waitFor(() =>
      expect(callsTo("word-series").at(-1)?.args.query).toMatchObject({
        split: "band",
        per: "month",
      }),
    );
    expect(currentHref()).toBe("/en/org/acme/reports?tab=words&split=band&per=month");
    expect(callsTo("words")).toHaveLength(1);
  });

  it("lets the dates choose the chart's bar length unless one is chosen for them", async () => {
    mocks.search = "tab=words&range=90";
    renderPage();
    const section = await screen.findByRole("region", { name: "Volume over time" });
    // Over 45 days, weeks, as the server works it out; nothing is sent for it.
    expect(within(section).getByRole("radio", { name: "Week" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await waitFor(() => expect(callsTo("word-series")).toHaveLength(1));
    expect(callsTo("word-series")[0].args.query).not.toHaveProperty("per");

    await userEvent.click(within(section).getByRole("radio", { name: "Day" }));
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=words&range=90&per=day`));
    // New dates go back to their own bar length.
    await userEvent.click(screen.getByRole("button", { name: /^Dates Last 90 days/ }));
    await userEvent.click(await screen.findByRole("button", { name: "This month" }));
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=words&range=month`));
    expect(within(section).getByRole("radio", { name: "Day" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("says what the chart folds, counts per task and cuts short, as its data has it", async () => {
    const series = (fields: Partial<WordCountSeries>) => ({
      "word-series": {
        wordSeries: createReportsWordSeries({ ...reportsWordCountSeries, ...fields }),
      },
    });
    const subtitle = async () =>
      (await screen.findByRole("region", { name: "Volume over time" })).querySelector("p")
        ?.textContent;
    // Five languages and Other; weeks from the period's first Monday, the last one cut short.
    mocks.search = "tab=words&split=language&per=week";
    mocks.bodies = {
      ...reportsResponseBodies(),
      ...series({
        split: "language",
        groups: [
          ...["da-DK", "de-DE", "fr-FR", "it-IT", "ja-JP"].map((key) => ({
            key,
            name: null,
            other: false,
          })),
          { key: null, name: null, other: true },
        ],
        points: [
          { start: "2026-09-28", units: [6, 5, 4, 3, 2, 1] },
          { start: "2026-10-19", units: [6, 5, 4, 3, 2, 1] },
        ],
      }),
    };
    const first = renderPage();
    await waitFor(async () =>
      expect(await subtitle()).toBe(
        "Words that arrived. The five largest languages on their own, the rest as Other. Weeks start on Monday, UTC. A bar at either end counts only the days within these dates.",
      ),
    );
    first.unmount();

    // Task steps: each named, and a string in several tasks counted in each, for arrived work.
    const steps = series({
      split: "task_step",
      per: "day",
      groups: ["translate", "post_edit", "no_task"].map((key) => ({
        key,
        name: null,
        other: false,
      })),
      points: [{ start: "2026-10-01", units: [3, 2, 1] }],
    });
    mocks.search = "tab=words&split=task_step";
    mocks.bodies = { ...reportsResponseBodies(), ...steps };
    const second = renderPage();
    const section = await screen.findByRole("region", { name: "Volume over time" });
    for (const name of ["Translate", "Post-edit", "No task (content editor)"])
      expect(await within(section).findByText(name)).toBeInTheDocument();
    expect(await subtitle()).toBe(
      "Words that arrived. A string in more than one task counts in each. Days are in UTC.",
    );
    second.unmount();

    // Finished work is one record per finish, so nothing is said of tasks.
    mocks.search = "tab=words&split=task_step&mode=finished";
    mocks.bodies = {
      ...reportsResponseBodies(),
      "word-series": {
        wordSeries: { ...steps["word-series"].wordSeries, mode: "finished" as const },
      },
    };
    renderPage();
    await waitFor(async () => expect(await subtitle()).toBe("Words finished. Days are in UTC."));
  });

  it("hides the chart when nothing happened in the period", async () => {
    mocks.search = "tab=words";
    mocks.bodies = {
      ...reportsResponseBodies(),
      "word-series": {
        wordSeries: createReportsWordSeries({ ...reportsWordCountSeries, groups: [], points: [] }),
      },
    };
    renderPage();
    await screen.findByRole("table", { name: "Word counts" });
    expect(screen.queryByRole("region", { name: "Volume over time" })).toBeNull();
  });

  it("lists each match band's share of the table", async () => {
    mocks.search = "tab=words";
    renderPage();
    const bands = await screen.findByRole("region", { name: "Match bands" });
    expect(
      within(bands)
        .getAllByRole("listitem")
        .map((band) => band.textContent),
    ).toEqual(["Repetition2,0003%", "100%4,0007%", "New52,29090%"]);
  });

  it("groups word counts by language and by task step", async () => {
    mocks.search = "tab=words&group=language";
    mocks.bodies = {
      ...reportsResponseBodies(),
      words: {
        wordCounts: {
          unit: "words",
          step: "translation",
          mode: "arrived",
          groupBy: "language",
          ...createReportsWordCounts({
            rows: createReportsWordCounts().rows.map((row) => ({
              ...row,
              projectId: null,
              projectName: null,
            })),
          }),
        },
      },
    };
    renderPage();
    const table = await screen.findByRole("table", { name: "Word counts" });
    expect(callsTo("words")[0].args.query).toMatchObject({ groupBy: "language" });
    expect(within(table).queryByRole("columnheader", { name: "Project" })).toBeNull();
    expect(within(table).getByRole("columnheader", { name: "Language" })).toBeInTheDocument();

    mocks.bodies = {
      ...mocks.bodies,
      words: {
        wordCounts: {
          unit: "words",
          step: "translation",
          mode: "arrived",
          groupBy: "task_step",
          ...createReportsWordCounts({
            // Only a task row holds "Not matched"; the totals, counted once per project, do not.
            rows: createReportsWordCounts().rows.map((row, index) => ({
              ...row,
              projectId: null,
              projectName: null,
              taskStep: index === 0 ? "translate" : "no_task",
              bands: index === 0 ? { ...row.bands, unavailable: 40 } : row.bands,
            })),
          }),
        },
      },
    };
    await userEvent.click(screen.getByRole("radio", { name: "By task step" }));
    await waitFor(() =>
      expect(
        within(screen.getByRole("table", { name: "Word counts" })).getByRole("columnheader", {
          name: "Task step",
        }),
      ).toBeInTheDocument(),
    );
    const byStep = screen.getByRole("table", { name: "Word counts" });
    expect(byStep).toHaveTextContent("Translate");
    expect(byStep).toHaveTextContent("No task (content editor)");
    expect(within(byStep).getByRole("columnheader", { name: "Not matched" })).toBeInTheDocument();
    expect(callsTo("words").at(-1)?.args.query).toMatchObject({ groupBy: "task_step" });
    // Rows count a string in each of its tasks; the total counts it once.
    expect(
      screen.getByText(/A string held by more than one task counts in each task's row/),
    ).toBeInTheDocument();
  });

  it("shows AI usage by area then model, with billing's charge, and narrows to a row", async () => {
    mocks.search = "tab=ai&ai2=model";
    renderPage();
    // The card and the table's total.
    expect(await screen.findAllByText("$41.25")).toHaveLength(2);
    // The filter bar's dates (project, task, area, channel and key are in the Filter menu), then the
    // table's two groupings.
    expect(filterLabels()).toEqual(["Dates", "Group by", "Then by"]);
    expect(callsTo("ai-usage")[0]?.args.query).toMatchObject({
      groupBy: "area",
      thenBy: "model",
      rankBy: "tokens",
      page: "1",
    });
    expect(
      screen.getByText(
        "3 runs, images or videos have no AI credit recorded by billing, so AI credit used leaves them out.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "260 runs, images or videos used your own provider key, which uses no plan credit.",
      ),
    ).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Breakdown" });
    // Calls on the workspace's own key cost no plan credit; a gap in billing is never $0.
    expect(within(table).getAllByText("Own key")).toHaveLength(2);
    expect(within(table).getAllByText("3 not recorded").length).toBeGreaterThan(0);

    // A group narrows the tab to it and shows its second-level groups next.
    await userEvent.click(within(table).getByRole("button", { name: "Show only Translation" }));
    await waitFor(() =>
      expect(currentHref()).toBe("/en/org/acme/reports?tab=ai&ai=model&area=translation"),
    );
    await userEvent.click(
      within(table).getByRole("button", {
        name: "Show only openai/gpt-6-luna under Translation",
      }),
    );
    await waitFor(() =>
      expect(currentHref()).toBe(
        "/en/org/acme/reports?tab=ai&ai=model&area=translation&model=openai%2Fgpt-6-luna",
      ),
    );
  });

  it("shows Lara by its characters, and leaves characters out when no Lara was used", async () => {
    mocks.search = "tab=ai&ai=model";
    const lara = {
      ...reportsAiUsage.totals,
      calls: 2,
      inputTokens: 0,
      outputTokens: 0,
      cacheAndReasoningTokens: 0,
      characters: 1_500,
      images: 0,
      videos: 0,
      chargeUsd: "0.03000000",
      unrecordedCharges: 0,
      ownKeyCalls: 0,
    };
    mocks.bodies = {
      ...reportsResponseBodies(),
      "ai-usage": {
        aiUsage: {
          ...reportsAiUsage,
          groupBy: "model",
          thenBy: null,
          totals: lara,
          rows: [{ key: "lara/lara", label: null, ...lara, children: [] }],
        },
      },
    };
    const { unmount } = renderPage();
    const card = (await screen.findByText("Characters translated")).closest<HTMLElement>(
      "[data-slot=stat]",
    )!;
    expect(within(card).getByText("1.5K")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Breakdown" });
    expect(within(table).getByRole("columnheader", { name: "Characters" })).toBeInTheDocument();
    expect(within(table).getByRole("button", { name: "Show only Lara" })).toBeInTheDocument();
    unmount();

    mocks.bodies = reportsResponseBodies();
    renderPage();
    await screen.findByRole("table", { name: "Breakdown" });
    expect(screen.queryByText("Characters translated")).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Characters" })).toBeNull();
  });

  it("narrows only where a filter can stand for the row, and keeps the chosen task", async () => {
    mocks.search = "tab=ai&task=job_release&ai=project&ai2=model";
    const totals = {
      calls: 4,
      inputTokens: 400,
      outputTokens: 40,
      cacheAndReasoningTokens: 0,
      characters: 0,
      images: 0,
      videos: 0,
      chargeUsd: "0.00400000",
      unrecordedCharges: 0,
      ownKeyCalls: 0,
    };
    mocks.bodies = {
      ...reportsResponseBodies(),
      "ai-usage": {
        aiUsage: {
          ...reportsAiUsage,
          groupBy: "project",
          thenBy: "model",
          rows: [
            {
              key: "project_web",
              label: "Web app",
              ...totals,
              children: [
                { key: "openai/gpt-6-luna", label: null, ...totals },
                { key: null, label: null, other: true, ...totals },
              ],
            },
            {
              key: null,
              label: null,
              ...totals,
              children: [{ key: "openai/gpt-6-luna", label: null, ...totals }],
            },
          ],
        },
      },
    };
    const { unmount } = renderPage();
    const table = await screen.findByRole("table", { name: "Breakdown" });
    // A fraction of a cent is not shown as $0.00.
    expect(within(table).getAllByText("Under $0.01").length).toBeGreaterThan(0);
    // No filter stands for calls outside any project, nor for "Other", nor for rows under them.
    expect(
      within(table)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["Web app", "openai/gpt-6-luna"]);
    await userEvent.click(
      within(table).getByRole("button", { name: "Show only openai/gpt-6-luna under Web app" }),
    );
    await waitFor(() =>
      expect(currentHref()).toBe(
        "/en/org/acme/reports?tab=ai&project=project_web&task=job_release&ai=model&model=openai%2Fgpt-6-luna",
      ),
    );
    unmount();

    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Show only Web app" }));
    await waitFor(() =>
      expect(currentHref()).toBe(
        "/en/org/acme/reports?tab=ai&project=project_web&task=job_release&ai=model",
      ),
    );
    // With a project chosen, project rows narrow no further.
    expect(screen.queryByRole("button", { name: "Show only Web app" })).toBeNull();
  });

  it("compares AI credit only where billing recorded it, and narrows with the filter bar", async () => {
    mocks.search = "tab=ai";
    mocks.bodies = {
      ...reportsResponseBodies(),
      "ai-usage": {
        aiUsage: {
          ...reportsAiUsage,
          // The period before: every run on our AI with no credit recorded.
          previous: {
            ...reportsAiUsage.previous,
            chargeUsd: "0.00000000",
            unrecordedCharges: 2_120,
          },
        },
      },
    };
    const { unmount } = renderPage();
    const card = (await screen.findByText("AI credit used")).closest<HTMLElement>(
      "[data-slot=stat]",
    )!;
    expect(within(card).getByText("No change to show")).toBeInTheDocument();
    expect(within(card).queryByText(/vs previous/)).toBeNull();
    unmount();

    // Some credit recorded, but more than 5% of the runs on our AI without: still no base.
    const before = (unrecordedCharges: number) => ({
      ...reportsAiUsage.previous,
      chargeUsd: "30.00000000",
      unrecordedCharges,
    });
    for (const [unrecorded, compared] of [
      [212, false],
      [100, true],
    ] as const) {
      mocks.bodies = {
        ...reportsResponseBodies(),
        "ai-usage": { aiUsage: { ...reportsAiUsage, previous: before(unrecorded) } },
      };
      const view = renderPage();
      const shown = (await screen.findByText("AI credit used")).closest<HTMLElement>(
        "[data-slot=stat]",
      )!;
      expect(Boolean(within(shown).queryByText(/vs previous/)), String(unrecorded)).toBe(compared);
      view.unmount();
    }
    renderPage();

    await chooseFilter("Key", "Your own key");
    await waitFor(() => expect(currentHref()).toBe("/en/org/acme/reports?tab=ai&key=own_key"));
    // The chosen filter shows as a chip that clears it.
    await userEvent.click(await screen.findByRole("button", { name: "Remove Key filter" }));
    await waitFor(() => expect(currentHref()).toBe("/en/org/acme/reports?tab=ai"));
  });

  it("keeps a row whose filter is already set as text, and narrows the rows under it", async () => {
    mocks.search = "tab=ai&ai2=model&area=translation";
    renderPage();
    const table = await screen.findByRole("table", { name: "Breakdown" });
    expect(within(table).queryByRole("button", { name: "Show only Translation" })).toBeNull();
    await userEvent.click(
      within(table).getByRole("button", {
        name: "Show only openai/gpt-6-luna under Translation",
      }),
    );
    await waitFor(() =>
      expect(currentHref()).toBe(
        "/en/org/acme/reports?tab=ai&ai=model&area=translation&model=openai%2Fgpt-6-luna",
      ),
    );
  });

  it("narrows within a project's own Reports page", async () => {
    mocks.search = "tab=ai&ai=project&ai2=model";
    mocks.bodies = {
      ...reportsResponseBodies(),
      "ai-usage": {
        aiUsage: {
          ...reportsAiUsage,
          groupBy: "project",
          thenBy: "model",
          rows: [
            {
              ...reportsAiUsage.rows[0]!,
              key: "project_web",
              label: "Web app",
            },
          ],
        },
      },
    };
    renderPage("project_web");
    const table = await screen.findByRole("table", { name: "Breakdown" });
    expect(callsTo("ai-usage")[0]?.args.query).toMatchObject({ projectId: "project_web" });
    // The project is fixed, so its row is not a filter, but the rows under it are.
    expect(within(table).queryByRole("button", { name: "Show only Web app" })).toBeNull();
    await userEvent.click(
      within(table).getByRole("button", { name: "Show only openai/gpt-6-luna under Web app" }),
    );
    await waitFor(() =>
      expect(currentHref()).toBe("/en/org/acme/reports?tab=ai&ai=model&model=openai%2Fgpt-6-luna"),
    );
  });

  it("lists the details chosen from a row, each removable", async () => {
    mocks.search = "tab=ai&model=openai/gpt-6-luna&automation=auto_1";
    mocks.bodies = {
      ...reportsResponseBodies(),
      "ai-usage": { aiUsage: { ...reportsAiUsage, automationName: "Nightly" } },
    };
    renderPage();
    expect(await screen.findByText(filterChip("Model", "openai/gpt-6-luna"))).toBeInTheDocument();
    // The automation's name comes with the usage.
    expect(await screen.findByText(filterChip("Automation", "Nightly"))).toBeInTheDocument();
    expect(callsTo("ai-usage")[0]?.args.query).toMatchObject({
      model: "openai/gpt-6-luna",
      automationId: "auto_1",
    });
    await userEvent.click(screen.getByRole("button", { name: "Remove filter: Model" }));
    await waitFor(() =>
      expect(currentHref()).toBe("/en/org/acme/reports?tab=ai&automation=auto_1"),
    );
    expect(screen.getByRole("button", { name: "Remove filter: Automation" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(currentHref()).toBe("/en/org/acme/reports?tab=ai"));
    expect(document.body).not.toHaveFocus();
  });

  it("estimates a project's own page whole when no task is chosen", async () => {
    mocks.search = "tab=estimate";
    renderPage("project_web");
    expect(
      await screen.findByText(/The whole project: every string it holds now/),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(callsTo("cost-estimate")[0]?.args.query).toMatchObject({ projectId: "project_web" }),
    );
    expect(callsTo("cost-estimate")[0]?.args.query?.jobIds ?? "").toBe("");
  });

  it("fixes the project on a project's own Reports page", async () => {
    renderPage("project_web");
    expect(await screen.findByText("Source words")).toBeInTheDocument();
    expect(filterLabels()).not.toContain("Project");
    await waitFor(() =>
      expect(callsTo("activity")[0]?.args.query).toMatchObject({ projectId: "project_web" }),
    );
  });

  it("estimates the chosen tasks and leaves a language without a rate blank", async () => {
    mocks.search = "tab=estimate&tasks=job_release,job_billing";
    renderPage();
    const table = await screen.findByRole("table", { name: "Cost estimate" });
    expect(callsTo("cost-estimate")[0].args.query).toMatchObject({
      jobIds: "job_release,job_billing",
      rateCard: "Standard 2026",
    });
    const rows = within(table).getAllByRole("row");
    const row = (language: string) =>
      rows.find((candidate) => candidate.textContent?.includes(language))?.textContent;
    expect(row("fr-FR")).toContain("No rate");
    expect(row("de-DE")).toContain("$0.12 / word");
    // Each row says which card applies to it and why, and the note names the card without a rate.
    expect(row("de-DE")).toContain("Standard 2026 · budget");
    expect(row("fr-FR")).toContain("Standard 2026 · chosen here");
    expect(screen.getByText(/fr-FR has no rate on Standard 2026/)).toBeInTheDocument();
  });

  it.each([
    { chosen: "", card: "Standard 2026" },
    { chosen: "&card=Agency B", card: "Agency B" },
    // A card that was removed falls back to the first.
    { chosen: "&card=Gone", card: "Standard 2026" },
  ])("names the default rate card the estimate uses: $card for '$chosen'", async (each) => {
    mocks.search = `tab=estimate&tasks=job_release${each.chosen}`;
    renderPage();
    expect(await screen.findByText(`Default rate card: ${each.card}`)).toBeInTheDocument();
    await screen.findByRole("table", { name: "Cost estimate" });
    // The test's browser would leave the page for the file.
    const save = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await userEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    save.mockRestore();
    expect(callsTo("cost-estimate")).toHaveLength(2);
    for (const call of callsTo("cost-estimate")) expect(call.args.query?.rateCard).toBe(each.card);
  });

  it("follows the default rate card when another is chosen, and says when there is none", async () => {
    mocks.search = "tab=estimate&tasks=job_release";
    const { unmount } = renderPage();
    await screen.findByText("Default rate card: Standard 2026");
    await chooseFilter("Rate card", "Agency B");
    expect(await screen.findByText("Default rate card: Agency B")).toBeInTheDocument();
    unmount();

    mocks.bodies = reportsResponseBodies(
      createReportsSettings({ rateCardNames: [], canManage: false }),
    );
    renderPage();
    expect(await screen.findByText("No rate cards yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View rates" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Manage rates" })).not.toBeInTheDocument();
  });

  it("names each row's own card, not the one chosen, and leaves fixed fees without one", async () => {
    mocks.search = "tab=estimate&tasks=job_release,job_billing&rateCard=Agency B";
    const [priced, unpriced] = reportsCostEstimate.rows;
    mocks.bodies["cost-estimate"] = {
      costEstimate: {
        ...reportsCostEstimate,
        unit: "words",
        rateCardName: "Agency B",
        rows: [
          { ...priced, pricedBy: ["task"] },
          { ...unpriced, pricedBy: ["chosen"], rateCardName: "Agency B" },
          {
            ...unpriced,
            targetLocale: "ja-JP",
            pricing: "fixed",
            pricedBy: [],
            rateCardName: null,
          },
        ],
      },
    };
    renderPage();
    const table = await screen.findByRole("table", { name: "Cost estimate" });
    const row = (language: string) =>
      within(table)
        .getAllByRole("row")
        .find((candidate) => candidate.textContent?.startsWith(language));
    expect(row("de-DE")?.textContent).toContain("Standard 2026 · task");
    expect(row("fr-FR")?.textContent).toContain("Agency B · chosen here");
    expect(within(row("ja-JP")!).getByText("Fixed fee")).toBeInTheDocument();
    expect(row("ja-JP")?.textContent).not.toContain("Agency B");
    expect(screen.getByText(/fr-FR has no rate on Agency B/)).toBeInTheDocument();
  });

  it("says when rows are priced by more than one card, and when the workspace has no card", async () => {
    mocks.search = "tab=estimate&tasks=job_release";
    const [priced] = reportsCostEstimate.rows;
    const estimate = (rows: typeof reportsCostEstimate.rows, incomplete: boolean) => ({
      costEstimate: {
        ...reportsCostEstimate,
        unit: "words",
        rows,
        totals: { ...reportsCostEstimate.totals, incomplete },
      },
    });
    mocks.bodies["cost-estimate"] = estimate(
      [
        { ...priced, pricedBy: ["budget"] },
        {
          ...priced,
          targetLocale: "ja-JP",
          rateId: "rate_ja",
          pricedBy: ["task"],
          rateCardName: "Agency B",
        },
      ],
      false,
    );
    const { unmount } = renderPage();
    expect(await screen.findByText("2 rate cards · translation and review")).toBeInTheDocument();
    unmount();

    mocks.bodies = reportsResponseBodies(createReportsSettings({ rateCardNames: [] }));
    mocks.bodies["cost-estimate"] = estimate(
      [{ ...reportsCostEstimate.rows[1], pricedBy: [], rateCardName: null }],
      true,
    );
    renderPage();
    const table = await screen.findByRole("table", { name: "Cost estimate" });
    expect(within(table).getByText("No rate card")).toBeInTheDocument();
    expect(
      screen.getByText(/fr-FR has no rate card, because the workspace has none yet/),
    ).toBeInTheDocument();
  });

  it("splits AI into on tasks and outside tasks, with AI outside any project as its own row", async () => {
    mocks.search = "tab=costs";
    renderPage();
    const table = await screen.findByRole("table", { name: "Costs by project" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Project", "People", "AI on tasks", "AI outside tasks", "Total"]);
    const cells = (name: string) =>
      within(table)
        .getAllByRole("row")
        .find((row) => row.textContent?.startsWith(name))
        ?.querySelectorAll("td");
    expect(Array.from(cells("Outside any project") ?? [], (cell) => cell.textContent)).toEqual([
      "Outside any project",
      "—",
      "$0.00",
      "$18.20",
      "$18.20",
    ]);
    expect(Array.from(cells("Total") ?? [], (cell) => cell.textContent)).toEqual([
      "Total",
      "$3,410.00",
      "$540.40",
      "$90.20",
      "$4,040.60",
    ]);
    expect(screen.getByText("Charged AI calls, on tasks and outside them")).toBeInTheDocument();
  });

  it("leaves out an empty outside-any-project row, and shows nothing spent only when nothing was", async () => {
    mocks.search = "tab=costs";
    const zero = {
      aiUsd: "0.00000000",
      aiOnTasksUsd: "0.00000000",
      aiOutsideTasksUsd: "0.00000000",
    };
    mocks.bodies.costs = { costs: { ...reportsCosts, outsideProjects: zero } };
    const { unmount } = renderPage();
    const table = await screen.findByRole("table", { name: "Costs by project" });
    expect(within(table).queryByText("Outside any project")).not.toBeInTheDocument();
    unmount();

    mocks.bodies.costs = { costs: { ...reportsCosts, rows: [], outsideProjects: zero } };
    const { unmount: unmountEmpty } = renderPage();
    expect(await screen.findByText("Nothing was spent in these dates.")).toBeInTheDocument();
    unmountEmpty();

    // Only AI outside any project: still a table, not "nothing spent".
    mocks.bodies.costs = { costs: { ...reportsCosts, rows: [] } };
    renderPage();
    const outsideOnly = await screen.findByRole("table", { name: "Costs by project" });
    expect(within(outsideOnly).getByText("Outside any project")).toBeInTheDocument();
  });

  it("leaves AI out while a language is chosen, and says so", async () => {
    mocks.search = "tab=costs&language=de-DE";
    const [project] = reportsCosts.rows;
    mocks.bodies.costs = {
      costs: {
        ...reportsCosts,
        rows: [{ ...project, aiUsd: null, aiOnTasksUsd: null, aiOutsideTasksUsd: null }],
        outsideProjects: null,
        totals: {
          ...reportsCosts.totals,
          aiUsd: null,
          aiOnTasksUsd: null,
          aiOutsideTasksUsd: null,
        },
      },
    };
    renderPage();
    const table = await screen.findByRole("table", { name: "Costs by project" });
    const cells = within(table)
      .getAllByRole("row")
      .find((row) => row.textContent?.startsWith("Web app"))
      ?.querySelectorAll("td");
    expect(Array.from(cells ?? [], (cell) => cell.textContent).slice(2, 4)).toEqual(["—", "—"]);
    expect(within(table).queryByText("Outside any project")).not.toBeInTheDocument();
    expect(screen.getByText(/AI charges are not split by language/)).toBeInTheDocument();
  });
});

describe("Quotes from an estimate that is read again", () => {
  const refusal = { error: "report_costs_forbidden", message: "You cannot see costs." };
  const quoteButton = () => screen.getByRole("button", { name: "Create quote" });

  /** The estimate, loaded and then read again with this answer. */
  async function reload(queryClient: QueryClient, status: number, body?: unknown) {
    mocks.statuses["cost-estimate"] = status;
    if (body) mocks.bodies["cost-estimate"] = body;
    await act(() => queryClient.invalidateQueries({ queryKey: ["reports", "acme"] }));
  }

  beforeEach(() => {
    mocks.search = "tab=estimate&tasks=job_release";
    vi.spyOn(window, "open").mockReturnValue(null);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([403, 404])(
    "offers no quote once go-svc refuses the estimate with %i",
    async (status) => {
      const { queryClient } = renderPage();
      await screen.findByRole("table", { name: "Cost estimate" });
      const loaded = mocks.bodies["cost-estimate"];
      expect(quoteButton()).toBeEnabled();

      await reload(queryClient, status, refusal);
      expect(await screen.findByText("Couldn't load this report.")).toBeInTheDocument();
      expect(quoteButton()).toBeDisabled();
      await userEvent.click(quoteButton());
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      // Access given back: trying again brings the figures and the quote back.
      mocks.statuses = {};
      mocks.bodies["cost-estimate"] = loaded;
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      await screen.findByRole("table", { name: "Cost estimate" });
      await userEvent.click(quoteButton());
      expect(await screen.findByRole("dialog", { name: "Create a quote" })).toBeInTheDocument();
    },
  );

  it("closes an open quote when the estimate is refused, and leaves it closed", async () => {
    const { queryClient } = renderPage();
    await screen.findByRole("table", { name: "Cost estimate" });
    const loaded = mocks.bodies["cost-estimate"];
    await userEvent.click(quoteButton());
    await screen.findByRole("dialog", { name: "Create a quote" });

    await reload(queryClient, 403, refusal);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(window.open).not.toHaveBeenCalled();
    expect(callsTo("cost-estimate/quote")).toEqual([]);

    await reload(queryClient, 200, loaded);
    await screen.findByRole("table", { name: "Cost estimate" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps an open quote when go-svc is only busy", async () => {
    const { queryClient } = renderPage();
    await screen.findByRole("table", { name: "Cost estimate" });
    await userEvent.click(quoteButton());
    const dialog = await screen.findByRole("dialog", { name: "Create a quote" });

    await reload(queryClient, 503, { error: "reports_busy", message: "Busy" });
    expect(
      await screen.findByText("Couldn't refresh these figures, so they may be out of date."),
    ).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Print or save as PDF" }));
    expect(window.open).toHaveBeenCalledTimes(1);
  });
});

describe("A language chosen before the project", () => {
  const chooseProject = (name: string) => chooseFilter("Project", name);

  beforeEach(() => {
    const settings = createReportsSettings();
    const [web, help] = settings.projects;
    mocks.bodies = reportsResponseBodies({
      ...settings,
      projects: [web!, { ...help!, targetLocales: ["fr-FR", "ja-JP"] }],
    });
  });

  it("is dropped with the switch when the new project does not have it", async () => {
    mocks.search = "tab=words&project=project_web&language=de-DE";
    renderPage();
    expect(
      await screen.findByRole("button", activeFilter("Language", "German (Germany) (de-DE)")),
    ).toBeInTheDocument();
    await chooseProject("Help centre");
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=words&project=project_help`));
    expect(
      screen.queryByRole("button", activeFilter("Language", "German (Germany) (de-DE)")),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(callsTo("words").at(-1)?.args.query).toMatchObject({ projectId: "project_help" }),
    );
    // One change: the new project was never read with the old language.
    expect(
      callsTo("words").filter(
        ({ args }) => args.query?.projectId === "project_help" && args.query.targetLocale,
      ),
    ).toEqual([]);
  });

  it("stays when both projects have it", async () => {
    mocks.search = "tab=words&project=project_web&language=ja-JP";
    renderPage();
    await chooseProject("Help centre");
    await waitFor(() =>
      expect(currentHref()).toBe(`${PATHNAME}?tab=words&project=project_help&language=ja-JP`),
    );
  });

  it("stays when the project filter is removed", async () => {
    mocks.search = "tab=words&project=project_web&language=de-DE";
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Remove Project filter" }));
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=words&language=de-DE`));
  });

  it("is dropped by a switch made on a tab that hides it", async () => {
    mocks.search = "tab=ai&project=project_web&language=de-DE";
    renderPage();
    await chooseProject("Help centre");
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=ai&project=project_help`));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("radio", { name: "Word counts" }));
    await waitFor(() =>
      expect(callsTo("words").at(-1)?.args.query).toMatchObject({ projectId: "project_help" }),
    );
    expect(callsTo("words").at(-1)?.args.query).not.toHaveProperty("targetLocale");
  });

  it("is dropped when an AI usage row narrows to a project without it", async () => {
    mocks.search = "tab=ai&ai=project&language=fr-FR";
    mocks.bodies["ai-usage"] = {
      aiUsage: {
        ...reportsAiUsage,
        groupBy: "project",
        thenBy: null,
        rows: [{ ...reportsAiUsage.rows[0], key: "project_web", label: "Web app", children: [] }],
      },
    };
    renderPage();
    const table = await screen.findByRole("table", { name: "Breakdown" });
    await userEvent.click(within(table).getByRole("button", { name: /Web app/ }));
    await waitFor(() => expect(currentHref()).toContain("project=project_web"));
    expect(currentHref()).not.toContain("language=");
  });
});

/** The estimate's task box, which is on the page, and Word counts', in the Filter menu. */
describe.each([
  { picker: "estimate", search: "tab=estimate", option: "option", loading: "Loading tasks…" },
  { picker: "filter", search: "tab=words", option: "menuitemradio", loading: "Loading…" },
])("Searching tasks in the $picker picker", ({ picker, search, option, loading }) => {
  const NO_MATCH = "No tasks with Reports data match.";
  const FAILED = "Couldn't load tasks.";

  async function openPicker() {
    if (picker === "filter") await openFilterField("Task");
    const input = await (picker === "filter"
      ? screen.findByRole("textbox", { name: /task/ })
      : screen.findByRole("combobox", { name: "Tasks" }));
    await userEvent.click(input);
    return input;
  }

  it("says it is loading until the search has answered", async () => {
    let answer = () => {};
    mocks.search = search;
    mocks.holds["get jobs"] = new Promise((resolve) => (answer = resolve));
    renderPage();
    await openPicker();
    expect(await screen.findByText(loading)).toBeInTheDocument();
    expect(screen.queryByText(NO_MATCH)).not.toBeInTheDocument();
    answer();
    expect(await screen.findByRole(option, { name: /Release 4.2 strings/ })).toBeInTheDocument();
    expect(screen.queryByText(loading)).not.toBeInTheDocument();
  });

  it("says nothing matches only when the search answered with nothing", async () => {
    mocks.search = search;
    mocks.bodies.jobs = { jobs: [] };
    renderPage();
    await openPicker();
    expect(await screen.findByText(NO_MATCH)).toBeInTheDocument();
    expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
  });

  it("says a search failed and tries it again", async () => {
    mocks.search = search;
    mocks.statuses.jobs = 503;
    const { jobs } = mocks.bodies;
    mocks.bodies.jobs = { error: "reports_busy", message: "Busy" };
    renderPage();
    const input = await openPicker();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(FAILED);
    expect(screen.queryByText(NO_MATCH)).not.toBeInTheDocument();

    mocks.statuses = {};
    mocks.bodies.jobs = jobs;
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    // Back in the search box, not lost with the button.
    expect(input).toHaveFocus();
    await userEvent.click(input);
    expect(await screen.findByRole(option, { name: /Release 4.2 strings/ })).toBeInTheDocument();
  });

  it("searches once when typing pauses, and offers no earlier results meanwhile", async () => {
    mocks.search = search;
    renderPage();
    const input = await openPicker();
    await screen.findByRole(option, { name: /Release 4.2 strings/ });
    mocks.bodies.jobs = { jobs: [reportsTasks[1]] };
    await userEvent.type(input, "bill");
    expect(screen.queryByRole(option, { name: /Release 4.2 strings/ })).not.toBeInTheDocument();
    expect(await screen.findByRole(option, { name: /billing articles/ })).toBeInTheDocument();
    expect(callsTo("jobs").flatMap(({ args }) => args.query?.q ?? [])).toEqual(["bill"]);
  });

  it("offers no tasks of the project before while the new one's load", async () => {
    mocks.search = search;
    renderPage();
    await openPicker();
    await screen.findByRole(option, { name: /Release 4.2 strings/ });
    await userEvent.keyboard("{Escape}");

    mocks.holds["get jobs"] = new Promise(() => {});
    await chooseFilter("Project", "Help centre");
    await userEvent.keyboard("{Escape}{Escape}");
    await openPicker();
    expect(await screen.findByText(loading)).toBeInTheDocument();
    expect(screen.queryByRole(option, { name: /Release 4.2 strings/ })).not.toBeInTheDocument();
  });
});

describe("Tasks chosen in a shared link", () => {
  const busy = { error: "reports_busy", message: "Busy" };

  it("names the task filter's task once it can be looked up again", async () => {
    mocks.search = "tab=words&task=job_release";
    mocks.statuses.jobs = 503;
    const { jobs } = mocks.bodies;
    mocks.bodies.jobs = busy;
    renderPage();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't load the chosen task.");
    expect(screen.getByRole("button", activeFilter("Task", "Unknown task"))).toBeInTheDocument();

    mocks.statuses = {};
    mocks.bodies.jobs = jobs;
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("button", activeFilter("Task", "Release 4.2 strings")),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("lets a task that could not be looked up be removed from the filter", async () => {
    mocks.search = "tab=words&task=job_release";
    mocks.statuses.jobs = 503;
    mocks.bodies.jobs = busy;
    renderPage();
    await screen.findByRole("button", activeFilter("Task", "Unknown task"));
    await userEvent.click(screen.getByRole("button", { name: "Remove Task filter" }));
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=words`));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an estimate's tasks that could not be looked up, each removable", async () => {
    mocks.search = "tab=estimate&tasks=job_release,job_billing";
    mocks.statuses.jobs = 503;
    mocks.bodies.jobs = busy;
    renderPage();
    const remove = await screen.findAllByRole("button", { name: "Remove Unknown task" });
    expect(remove).toHaveLength(2);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load tasks.");
    await userEvent.click(remove[0]!);
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=estimate&tasks=job_billing`));
  });

  it("shows a deleted task in an estimate, and drops it when another is added", async () => {
    mocks.search = "tab=estimate&tasks=job_deleted";
    renderPage();
    expect(await screen.findByRole("button", { name: "Remove Unknown task" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("combobox", { name: "Tasks" }));
    await userEvent.click(await screen.findByRole("option", { name: /Release 4.2 strings/ }));
    await waitFor(() => expect(currentHref()).toBe(`${PATHNAME}?tab=estimate&tasks=job_release`));
  });

  it("keeps the first of two quick picks while it is looked up", async () => {
    mocks.search = "tab=estimate";
    renderPage();
    await userEvent.click(await screen.findByRole("combobox", { name: "Tasks" }));
    const first = await screen.findByRole("option", { name: /Release 4.2 strings/ });
    mocks.holds["get jobs"] = new Promise(() => {});
    await userEvent.click(first);
    await userEvent.click(await screen.findByRole("option", { name: /billing articles/ }));
    await waitFor(() =>
      expect(currentHref()).toBe(`${PATHNAME}?tab=estimate&tasks=job_release%2Cjob_billing`),
    );
  });
});
