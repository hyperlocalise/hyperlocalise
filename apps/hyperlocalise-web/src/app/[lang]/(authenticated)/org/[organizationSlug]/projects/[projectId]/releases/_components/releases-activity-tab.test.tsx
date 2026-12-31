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
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const listMock = vi.hoisted(() => vi.fn());
const activityMock = vi.hoisted(() => vi.fn());
const searchParamsMock = vi.hoisted(() => ({ value: new URLSearchParams() }));

vi.mock("next/navigation", () => ({
  usePathname: () => null,
  useSearchParams: () => searchParamsMock.value,
}));

vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: {
            ":projectId": {
              "ota-distributions": {
                $get: (...args: unknown[]) => listMock(...args),
                activity: { $get: (...args: unknown[]) => activityMock(...args) },
              },
            },
          },
        },
      },
    },
  },
}));

import { ReleasesActivityTab } from "./releases-activity-tab";

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const refused = (status: number) => ({ ok: false, status, json: async () => ({}) });

const WEB = { id: "dist_1", name: "Web" };
const ADA = { id: "user_1", name: "Ada Lovelace" };
const RELEASED = {
  category: "publishing",
  id: "release_2",
  at: "2026-12-02T10:00:00.000000Z",
  actor: ADA,
  distribution: WEB,
  release: {
    id: "release_2",
    sequence: 2,
    status: "success",
    changes: { added: 3, updated: 1, removed: 0, localesChanged: 2, localesTotal: 3 },
  },
};
const MOVED = {
  category: "distributions",
  id: "event_1",
  at: "2026-12-01T10:00:00.000000Z",
  actor: null,
  distribution: WEB,
  kind: "moved",
  details: { fromDestination: null, toDestination: "Own bucket" },
};
const EXPERIMENT = {
  category: "experiments",
  id: "event_2",
  at: "2026-12-01T09:00:00.000000Z",
  actor: ADA,
  experiment: { id: "exp_1", name: "Checkout copy" },
  eventType: "hyperlab_experiment_status_changed",
  part: null,
  status: "active",
};

const page = (activity: unknown[], overrides: Record<string, unknown> = {}) =>
  ok({ activity, nextCursor: null, people: [ADA], experimentsIncluded: true, ...overrides });

function renderTab() {
  listMock.mockResolvedValue(ok({ distributions: [{ ...WEB }] }));
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })}
    >
      <IntlProvider locale="en" timeZone="UTC" messages={{}}>
        <ReleasesActivityTab organizationSlug="acme" projectId="project_1" />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

/** Where the button of the row with this text goes. */
const linkOf = (text: string) => {
  const row = screen.getAllByRole("listitem").find((item) => item.textContent?.includes(text));
  return within(row!).getByRole("link").getAttribute("href");
};

afterEach(() => {
  vi.clearAllMocks();
  searchParamsMock.value = new URLSearchParams();
});

async function openKinds(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /^Filter/ }));
  await user.click(await screen.findByRole("menuitem", { name: /^Kind of activity/ }));
}

describe("ReleasesActivityTab", () => {
  it("shows who did what, with links to the release, distribution and experiment", async () => {
    activityMock.mockResolvedValue(page([RELEASED, MOVED, EXPERIMENT]));
    renderTab();
    expect(await screen.findByText("4 translations changed · 2 languages")).toBeTruthy();
    expect(screen.getByText("Hyperlocalise CDN").closest("del")).toBeTruthy();
    expect(screen.getByText("Own bucket").closest("ins")).toBeTruthy();
    expect(screen.getByText("Times in UTC")).toBeTruthy();
    const base = "/org/acme/projects/project_1/releases?tab=distributions&distribution=dist_1";
    expect(linkOf("published release 2 of Web")).toBe(`${base}&view=history&release=release_2`);
    expect(linkOf("Unknown member moved Web")).toBe(base);
    expect(linkOf("turned on the experiment Checkout copy")).toBe(
      "/org/acme/hyperlab/experiments/exp_1",
    );
  });

  it("offers the experiments filter only to members who can read them", async () => {
    activityMock.mockResolvedValue(page([RELEASED], { experimentsIncluded: false }));
    renderTab();
    await screen.findByText("4 translations changed · 2 languages");
    await openKinds(userEvent.setup());
    expect(await screen.findByRole("menuitemcheckbox", { name: "Publishing" })).toBeTruthy();
    expect(screen.queryByRole("menuitemcheckbox", { name: "Experiments" })).toBeNull();
  });

  it("filters on the server and can clear filters that match nothing", async () => {
    searchParamsMock.value = new URLSearchParams("activityDistribution=dist_1");
    activityMock.mockImplementation(async ({ query }: { query: { category?: string } }) =>
      page(query.category ? [] : [RELEASED]),
    );
    const user = userEvent.setup();
    renderTab();
    await screen.findByText("4 translations changed · 2 languages");
    expect(activityMock.mock.lastCall?.[0].query.distributionId).toBe("dist_1");
    await openKinds(user);
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Distributions" }));
    await user.keyboard("{Escape}{Escape}");
    await user.click(await screen.findByRole("button", { name: "Clear filters" }));
    expect(await screen.findByText("4 translations changed · 2 languages")).toBeTruthy();
    expect(activityMock.mock.lastCall?.[0].query).not.toHaveProperty("distributionId");
  });

  it("keeps what is on screen when an older page fails, and tries again", async () => {
    let olderFails = true;
    activityMock.mockImplementation(async ({ query }: { query: { cursor?: string } }) => {
      if (!query.cursor) {
        return page([RELEASED], { nextCursor: "older" });
      }
      return olderFails ? refused(500) : page([MOVED], { people: null });
    });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole("button", { name: "Load older activity" }));
    expect(await screen.findByText("Couldn't load older activity.")).toBeTruthy();
    expect(screen.getByText("4 translations changed · 2 languages")).toBeTruthy();
    olderFails = false;
    await user.click(screen.getByRole("button", { name: "Load older activity" }));
    expect(await screen.findByText("Own bucket")).toBeTruthy();
    expect(screen.getByText("That is all the activity.")).toBeTruthy();
  });

  it("says when nothing happened yet", async () => {
    activityMock.mockResolvedValue(page([]));
    renderTab();
    expect(await screen.findByText("No release activity yet")).toBeTruthy();
  });

  it("shows access denied without a retry", async () => {
    activityMock.mockResolvedValue(refused(403));
    renderTab();
    expect(await screen.findByText("You don't have access to this section")).toBeTruthy();
    expect(activityMock).toHaveBeenCalledTimes(1);
  });
});
