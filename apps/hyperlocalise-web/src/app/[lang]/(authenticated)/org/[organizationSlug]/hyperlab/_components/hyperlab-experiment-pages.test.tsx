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
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  hyperlabAbExperimentDetail,
  hyperlabAssignmentsFixture,
  hyperlabAudiencesFixture,
  hyperlabCheckoutPack,
  hyperlabDistributionsFixture,
  hyperlabExperimentsFixture,
  hyperlabFlagsFixture,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import { HyperlabCreateExperimentPage } from "./hyperlab-create-experiment-page";
import { HyperlabExperimentDetail } from "./hyperlab-experiment-detail";
import { HyperlabExperimentsPage } from "./hyperlab-experiments-page";

const mocks = vi.hoisted(() => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  return {
    json,
    client: {} as Record<string, unknown>,
    detail: vi.fn(),
    readiness: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    testVisitor: vi.fn(),
    routerReplace: vi.fn(),
    toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  };
});

// Only the React build that Next bundles has this; the one the tests run on does not.
vi.mock("@/components/app-shell/store/use-app-shell-breadcrumb", () => ({
  useAppShellBreadcrumbAppend: () => undefined,
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  addTransitionType: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/acme/hyperlab",
  useRouter: () => ({ push: vi.fn(), replace: mocks.routerReplace }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("sonner", () => ({ toast: mocks.toast }));

vi.mock("./hyperlab-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./hyperlab-api")>()),
  useHyperlabClient: () => mocks.client,
}));

function renderPage(page: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>{page}</QueryClientProvider>
    </IntlProvider>,
  );
}

const { experiment, variants } = hyperlabAbExperimentDetail;

function serveExperiment(overrides: Partial<typeof experiment>) {
  mocks.detail.mockImplementation(async () =>
    mocks.json({
      ...hyperlabAbExperimentDetail,
      experiment: { ...experiment, ...overrides },
    }),
  );
}

function serveIssues(issues: unknown[]) {
  mocks.readiness.mockImplementation(async () =>
    mocks.json({ readiness: { ready: issues.length === 0, issues } }),
  );
}

function renderDetail(canWrite = true) {
  return renderPage(
    <HyperlabExperimentDetail
      organizationSlug="acme"
      experimentId={experiment.id}
      canWrite={canWrite}
    />,
  );
}

beforeEach(() => {
  window.history.replaceState(null, "", "/org/acme/hyperlab/experiments");
  serveExperiment({});
  serveIssues([]);
  mocks.create.mockImplementation(async () =>
    mocks.json({ experiment: { ...experiment, id: "exp_new", status: "draft" } }, 201),
  );
  mocks.update.mockImplementation(async () => mocks.json({ experiment }));
  Object.assign(mocks.client, {
    flags: { $get: async () => mocks.json({ flags: hyperlabFlagsFixture }) },
    assignments: { $get: async () => mocks.json({ assignments: hyperlabAssignmentsFixture }) },
    experiments: {
      $get: async () => mocks.json({ experiments: hyperlabExperimentsFixture }),
      $post: mocks.create,
      ":experimentId": {
        $get: mocks.detail,
        $put: mocks.update,
        readiness: { $get: mocks.readiness },
        "test-visitor": { $post: mocks.testVisitor },
      },
    },
    "ota-distributions": {
      $get: async () => mocks.json({ distributions: hyperlabDistributionsFixture }),
    },
    audiences: { $get: async () => mocks.json({ audiences: hyperlabAudiencesFixture }) },
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("HyperlabExperimentsPage", () => {
  it("narrows the list to a view kept in the URL, and offers a way back", async () => {
    const user = userEvent.setup();
    renderPage(<HyperlabExperimentsPage organizationSlug="acme" canWrite={false} />);
    expect(await screen.findByRole("link", { name: experiment.name })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "New experiment" })).toBeNull();

    await user.click(screen.getByText("Archived"));
    expect(await screen.findByText("No experiments match your filters")).toBeTruthy();
    expect(window.location.search).toBe("?view=archived");

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByRole("link", { name: experiment.name })).toBeTruthy();
    expect(window.location.search).toBe("");
  });

  it("opens the project a link asks for, without flag-only experiments", async () => {
    window.history.replaceState(null, "", `?project=${hyperlabCheckoutPack.projectId}`);
    renderPage(<HyperlabExperimentsPage organizationSlug="acme" canWrite />);
    expect(await screen.findByRole("link", { name: experiment.name })).toBeTruthy();
    expect(screen.queryByRole("link", { name: hyperlabExperimentsFixture[1].name })).toBeNull();
  });
});

describe("HyperlabCreateExperimentPage", () => {
  async function fillFlagOnly(user: ReturnType<typeof userEvent.setup>) {
    renderPage(<HyperlabCreateExperimentPage organizationSlug="acme" />);
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Banner");
    await user.click(screen.getByRole("button", { name: "New flag" }));
    await user.type(screen.getByPlaceholderText("japan-checkout-cta"), "banner");
  }

  it("saves a flag-only draft and opens it", async () => {
    const user = userEvent.setup();
    await fillFlagOnly(user);
    await user.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create.mock.calls[0][0].json).toMatchObject({
      name: "Banner",
      kind: "toggle",
      variants: [{ flags: [{ newFlagKey: "banner", enabled: true, payload: null }] }],
    });
    // It takes the place of the unsaved page in the history, so Back does not return to the form.
    await waitFor(() =>
      expect(mocks.routerReplace.mock.calls[0]?.[0]).toBe("/org/acme/hyperlab/experiments/exp_new"),
    );
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("shows what is missing and keeps every answer between steps", async () => {
    const user = userEvent.setup();
    renderPage(<HyperlabCreateExperimentPage organizationSlug="acme" />);
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText("Give the experiment a name.")).toBeTruthy();

    await user.type(screen.getByRole("textbox", { name: "Name" }), "Banner");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect((screen.getByRole("textbox", { name: "Name" }) as HTMLInputElement).value).toBe(
      "Banner",
    );
  });

  it("leaves a draft instead of starting when the server finds a conflict", async () => {
    const user = userEvent.setup();
    serveIssues([
      { code: "flag_conflict", blocking: false, flagKey: "banner", experimentName: "Other" },
    ]);
    await fillFlagOnly(user);
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: /^(Start|Schedule) experiment$/ }));

    await waitFor(() => expect(mocks.toast.warning).toHaveBeenCalled());
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});

describe("HyperlabExperimentDetail", () => {
  it("says what a running experiment lost", async () => {
    serveExperiment({
      status: "active",
      startAt: "2020-01-01T00:00:00.000Z",
      endAt: "2099-01-01T00:00:00.000Z",
    });
    serveIssues([
      {
        code: "pack_revoked",
        blocking: true,
        variantKey: "new-headline",
        distributionName: "Checkout trial strings",
      },
      {
        code: "pack_locale_limited",
        blocking: false,
        variantKey: "control",
        distributionName: "Checkout strings",
        locales: ["ja-JP"],
      },
    ]);
    renderDetail();
    expect(await screen.findByText("This experiment needs attention")).toBeTruthy();
    expect(screen.getByText(/Checkout trial strings, linked to new-headline/)).toBeTruthy();
    expect(screen.getByText(/Checkout strings, linked to control, has no/)).toBeTruthy();
  });

  it("shows the server's reasons when it refuses to start, and stays open", async () => {
    const user = userEvent.setup();
    serveExperiment({ status: "draft" });
    mocks.update.mockImplementation(async () =>
      mocks.json(
        {
          error: "experiment_not_ready",
          message: "Not ready",
          details: {
            issues: [
              {
                code: "pack_unpublished",
                blocking: true,
                variantKey: "control",
                distributionName: "Checkout strings",
              },
            ],
          },
        },
        409,
      ),
    );
    renderDetail();
    await user.click(await screen.findByRole("button", { name: /^(Start|Schedule) experiment$/ }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await user.click(dialog.getByRole("button", { name: /^(Start|Schedule) experiment$/ }));
    expect(await dialog.findByText(/has no release yet/)).toBeTruthy();
    expect(mocks.toast.error).not.toHaveBeenCalled();
  });

  it("ends a running experiment by moving its end to now", async () => {
    const user = userEvent.setup();
    serveExperiment({
      status: "active",
      startAt: "2020-01-01T00:00:00.000Z",
      endAt: "2099-01-01T00:00:00.000Z",
    });
    renderDetail();
    await user.click(await screen.findByRole("button", { name: "End experiment" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText(/Its flags turn off for every visitor/)).toBeTruthy();
    await user.click(dialog.getByRole("button", { name: "End experiment" }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
    const { json } = mocks.update.mock.calls[0][0];
    expect(Object.keys(json)).toEqual(["endAt"]);
    expect(Math.abs(Date.now() - new Date(json.endAt).getTime())).toBeLessThan(60_000);
  });

  it("lets someone without write access look and test, but not change", async () => {
    renderDetail(false);
    expect(await screen.findByText(/^View only/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Test visitor" })).toBeTruthy();
    expect(screen.getAllByText(variants[0].key).length).toBeGreaterThan(0);
    for (const name of ["Rename", "Add flag", "Make control", "Return to draft", "Archive"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  it.each([
    [
      { outcome: "outside_audience", delivery: "running", variant: null, flags: [], pack: null },
      "Outside the audience",
    ],
    [
      { outcome: "outside_traffic", delivery: "running", variant: null, flags: [], pack: null },
      "Not in the test",
    ],
    [
      {
        outcome: "matched",
        delivery: "running",
        variant: { id: "v", key: "new-headline" },
        flags: [{ key: "headline", enabled: true, value: true, answeredBy: null }],
        pack: {
          status: "locale_missing",
          distributionId: "d",
          name: "Checkout trial strings",
          hash: "b".repeat(32),
          baseUrl: null,
          format: "json",
          sequence: 1,
          locale: null,
          locales: ["ja-JP"],
        },
      },
      "Checkout trial strings has no fr-FR, so the app shows its built-in text.",
    ],
  ])("explains a visitor result (%#)", async (result, text) => {
    const user = userEvent.setup();
    mocks.testVisitor.mockImplementation(async () => mocks.json({ result }));
    renderDetail();
    await user.click(await screen.findByRole("button", { name: "Test visitor" }));
    await user.type(await screen.findByRole("textbox", { name: "Visitor ID" }), "visitor-1");
    await user.type(screen.getByRole("textbox", { name: "App language" }), "fr-FR");
    await user.click(screen.getByRole("button", { name: "Check" }));
    expect(within(await screen.findByTestId("visitor-result")).getByText(text)).toBeTruthy();
  });
});
