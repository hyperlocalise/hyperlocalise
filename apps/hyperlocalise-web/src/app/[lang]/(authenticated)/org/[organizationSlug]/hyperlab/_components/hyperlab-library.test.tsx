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
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  hyperlabAbExperimentDetail,
  hyperlabAssignmentsFixture,
  hyperlabAudiencesFixture,
  hyperlabAudienceUsage,
  hyperlabCheckoutAssignment,
  hyperlabCheckoutFlag,
  hyperlabExperimentsFixture,
  hyperlabFlagsFixture,
  hyperlabFlagUsage,
  hyperlabJapanAudience,
  hyperlabNoUsage,
  hyperlabThemeConfig,
  hyperlabThemeFlag,
} from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import type { HyperlabUsage } from "@/packages/hyperlab/tracking-usage/usage";
import { HyperlabAudienceDetail } from "./hyperlab-audience-detail";
import { HyperlabFlagDetail } from "./hyperlab-flag-detail";
import { HyperlabAudienceLibrary, HyperlabFlagLibrary } from "./hyperlab-library";

const mocks = vi.hoisted(() => ({
  client: {} as Record<string, unknown>,
  audience: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
  flag: { get: vi.fn(), put: vi.fn(), putConfig: vi.fn(), delete: vi.fn() },
  assignment: { put: vi.fn(), delete: vi.fn() },
  routerReplace: vi.fn(),
}));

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

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("./hyperlab-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./hyperlab-api")>()),
  useHyperlabClient: () => mocks.client,
}));

const ok = (body: unknown) => Response.json(body);
const refuse = (status: number, error: string, message: string, details?: unknown) =>
  Response.json({ error, message, details }, { status });

/** Another experiment, which started to use the item after the page loaded. */
function withNewExperiment(usage: HyperlabUsage): HyperlabUsage {
  const [experiment] = hyperlabFlagUsage.experiments;
  return {
    revision: "changed",
    experiments: [
      ...usage.experiments,
      { ...experiment!, id: "new-experiment", name: "Newly linked test" },
    ],
  };
}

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

function serveAudience(usage: HyperlabUsage) {
  mocks.audience.get.mockImplementation(async () => ok({ audience: hyperlabJapanAudience, usage }));
}

const button = (name: string) => screen.getByRole("button", { name });
const jsonOf = (mock: ReturnType<typeof vi.fn>, call = 0) =>
  (mock.mock.calls[call]![0] as { json: Record<string, unknown> }).json;

beforeEach(() => {
  vi.clearAllMocks();
  serveAudience(hyperlabAudienceUsage);
  mocks.audience.put.mockImplementation(async () => ok({ audience: hyperlabJapanAudience }));
  mocks.audience.post.mockImplementation(async () => ok({ audience: hyperlabJapanAudience }));
  mocks.audience.delete.mockImplementation(async () => new Response(null, { status: 204 }));
  mocks.flag.get.mockImplementation(async () =>
    ok({
      flag: hyperlabCheckoutFlag,
      config: { flagId: hyperlabCheckoutFlag.id, value: null },
      usage: hyperlabFlagUsage,
    }),
  );
  mocks.flag.put.mockImplementation(async () => ok({}));
  mocks.flag.putConfig.mockImplementation(async () => ok({}));
  mocks.assignment.put.mockImplementation(async () => ok({}));
  mocks.assignment.delete.mockImplementation(async () => new Response(null, { status: 204 }));
  Object.assign(mocks.client, {
    audiences: {
      $get: async () => ok({ audiences: hyperlabAudiencesFixture }),
      $post: mocks.audience.post,
      ":audienceId": {
        $get: mocks.audience.get,
        $put: mocks.audience.put,
        $delete: mocks.audience.delete,
      },
    },
    flags: {
      $get: async () => ok({ flags: hyperlabFlagsFixture }),
      ":flagId": {
        $get: mocks.flag.get,
        $put: mocks.flag.put,
        $delete: mocks.flag.delete,
        config: { $put: mocks.flag.putConfig },
      },
    },
    assignments: {
      $get: async () => ok({ assignments: hyperlabAssignmentsFixture }),
      ":assignmentId": { $put: mocks.assignment.put, $delete: mocks.assignment.delete },
    },
    experiments: {
      $get: async () => ok({ experiments: hyperlabExperimentsFixture }),
      ":experimentId": { $get: async () => ok(hyperlabAbExperimentDetail) },
    },
  });
});

describe("shared libraries", () => {
  it("lists every workspace audience with its use, and narrows to a project or to unused", async () => {
    renderPage(
      <HyperlabAudienceLibrary organizationSlug="acme" projectId="prj_store" canWrite={false} />,
    );
    const link = await screen.findByRole("link", { name: "Visitors in Japan" });
    expect(link).toHaveAttribute("href", expect.stringMatching(/projects\/prj_store\/releases/));
    expect(screen.getByText("1 experiment")).toBeInTheDocument();
    expect(screen.queryByText("New audience")).toBeNull();

    fireEvent.click(button("Unused"));
    expect(screen.queryByText("Visitors in Japan")).toBeNull();
    expect(screen.getByText("Paid plans")).toBeInTheDocument();

    fireEvent.click(button("Used in this project"));
    expect(screen.getByText("Visitors in Japan")).toBeInTheDocument();
    expect(screen.queryByText("Paid plans")).toBeNull();
  });

  it("shows what each flag does", async () => {
    renderPage(<HyperlabFlagLibrary organizationSlug="acme" canWrite />);
    expect(await screen.findByText("Japan checkout headline")).toBeInTheDocument();
    expect(screen.getByText('{"palette": "grove"}')).toBeInTheDocument();
    expect(screen.getByText("Manage Hyperlab API keys")).toBeInTheDocument();
  });
});

describe("audience editor", () => {
  const renderAudience = (audienceId: string | null = hyperlabJapanAudience.id) =>
    renderPage(<HyperlabAudienceDetail organizationSlug="acme" audienceId={audienceId} canWrite />);
  const findName = () => screen.findByRole("textbox", { name: "Name" });

  it("marks a rule that cannot be saved, then creates the audience", async () => {
    const user = userEvent.setup();
    renderAudience(null);
    await user.type(await findName(), "Visitors in France");
    await user.click(button("Create audience"));
    expect(screen.getByText("Enter a value.")).toBeInTheDocument();
    expect(mocks.audience.post).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("Value"), "FR");
    await user.click(button("Create audience"));
    await waitFor(() => expect(mocks.routerReplace).toHaveBeenCalled());
    expect(jsonOf(mocks.audience.post)).toEqual({
      name: "Visitors in France",
      description: null,
      criterion: { type: "attribute", name: "country", match: "exact", value: "FR" },
    });
  });

  it("tests a visitor against the rules on screen", async () => {
    const user = userEvent.setup();
    renderAudience();
    const sample = await screen.findByRole("textbox", { name: "Country" });
    await user.type(sample, "FR");
    await user.click(button("Run test"));
    expect(screen.getByText("Does not match this audience")).toBeInTheDocument();

    await user.clear(sample);
    await user.type(sample, "JP");
    expect(screen.queryByText("Does not match this audience")).toBeNull();
    await user.click(button("Run test"));
    expect(screen.getByText("Matches this audience")).toBeInTheDocument();
  });

  it("reviews a shared edit, keeps it when the save fails, and retries", async () => {
    const user = userEvent.setup();
    mocks.audience.put.mockImplementationOnce(async () => refuse(500, "internal", "boom"));
    renderAudience();
    await user.type(await findName(), " v2");
    await user.click(button("Review changes"));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Japan checkout headline")).toBeInTheDocument();
    expect(within(dialog).getByText("Running now")).toBeInTheDocument();
    expect(mocks.audience.put).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Update audience" }));
    expect(await within(dialog).findByText("Your changes were not saved")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Update audience" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(jsonOf(mocks.audience.put, 1)).toMatchObject({
      name: "Visitors in Japan v2",
      expectedUpdatedAt: hyperlabJapanAudience.updatedAt,
      expectedUsageRevision: hyperlabAudienceUsage.revision,
    });
  });

  it("asks for another review when an experiment started to use the audience", async () => {
    const user = userEvent.setup();
    serveAudience(hyperlabNoUsage);
    mocks.audience.put.mockImplementationOnce(async () =>
      refuse(409, "audience_usage_changed", "changed", {
        usage: withNewExperiment(hyperlabNoUsage),
      }),
    );
    renderAudience();
    await user.type(await findName(), " v2");
    await user.click(button("Save changes"));

    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Newly linked test")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Update audience" }));
    await waitFor(() => expect(mocks.audience.put).toHaveBeenCalledTimes(2));
    expect(jsonOf(mocks.audience.put, 1)).toMatchObject({ expectedUsageRevision: "changed" });
  });

  it("does not overwrite an edit someone else saved", async () => {
    const user = userEvent.setup();
    serveAudience(hyperlabNoUsage);
    const newer = {
      ...hyperlabJapanAudience,
      name: "Their name",
      updatedAt: "2026-10-01T00:00:00.000Z",
    };
    mocks.audience.put.mockImplementationOnce(async () =>
      refuse(409, "audience_changed", "changed", { audience: newer }),
    );
    renderAudience();
    const name = await findName();
    await user.type(name, " v2");
    await user.click(button("Save changes"));

    await user.click(await screen.findByRole("button", { name: "Keep my edits" }));
    expect(name).toHaveValue("Visitors in Japan v2");
  });

  it("blocks deleting an audience in use", async () => {
    const user = userEvent.setup();
    renderAudience();
    await user.click(await screen.findByRole("button", { name: "Delete audience" }));
    const dialog = await screen.findByRole("alertdialog", {
      name: "Visitors in Japan is still in use",
    });
    expect(within(dialog).queryByRole("button", { name: "Delete audience" })).toBeNull();
  });

  it("shows an experiment that was linked while the audience was being deleted", async () => {
    const user = userEvent.setup();
    serveAudience(hyperlabNoUsage);
    mocks.audience.delete.mockImplementationOnce(async () =>
      refuse(409, "audience_in_use", "in use", { usage: withNewExperiment(hyperlabNoUsage) }),
    );
    renderAudience();
    await user.click(await screen.findByRole("button", { name: "Delete audience" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Delete audience" }));
    const inUse = await screen.findByRole("alertdialog", {
      name: "Visitors in Japan is still in use",
    });
    expect(within(inUse).getByText("Newly linked test")).toBeInTheDocument();
    expect(mocks.routerReplace).not.toHaveBeenCalled();
  });
});

describe("flag editor", () => {
  const renderFlag = (flagId = hyperlabCheckoutFlag.id, canWrite = true) =>
    renderPage(<HyperlabFlagDetail organizationSlug="acme" flagId={flagId} canWrite={canWrite} />);

  function serveSetting() {
    mocks.flag.get.mockImplementation(async () =>
      ok({ flag: hyperlabThemeFlag, config: hyperlabThemeConfig, usage: hyperlabNoUsage }),
    );
  }

  it("lists every experiment that uses the flag, and blocks deleting it", async () => {
    const user = userEvent.setup();
    mocks.flag.get.mockImplementation(async () =>
      ok({
        flag: hyperlabCheckoutFlag,
        config: { flagId: hyperlabCheckoutFlag.id, value: null },
        usage: withNewExperiment(hyperlabFlagUsage),
      }),
    );
    renderFlag();
    expect(await screen.findByText("Japan checkout headline")).toBeInTheDocument();
    expect(screen.getByText("Newly linked test")).toBeInTheDocument();
    expect(screen.getAllByText("Checkout trial strings")).toHaveLength(2);

    await user.click(button("Delete flag"));
    const dialog = await screen.findByRole("alertdialog", {
      name: "japan-checkout-cta is still in use",
    });
    await user.click(within(dialog).getByRole("button", { name: "Review assignments" }));
    expect(mocks.flag.delete).not.toHaveBeenCalled();
  });

  it("offers no changes to a member who can only read", async () => {
    renderFlag(hyperlabCheckoutFlag.id, false);
    expect(await screen.findByRole("group", { name: /^Description/ })).toBeVisible();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Delete|Edit|Remove|Save|Add/ })).toBeNull();
  });

  it("refuses broken JSON and repeated keys", async () => {
    serveSetting();
    renderFlag(hyperlabThemeFlag.id);
    const editor = await screen.findByRole("textbox", { name: "JSON value" });
    fireEvent.change(editor, { target: { value: '{"a":1,"a":2}' } });
    fireEvent.click(button("Save changes"));
    expect(screen.getByText(/The key a appears twice/)).toBeInTheDocument();
    fireEvent.change(editor, { target: { value: "{" } });
    fireEvent.click(button("Save changes"));
    expect(screen.getByText(/not valid JSON/)).toBeInTheDocument();
    expect(mocks.flag.putConfig).not.toHaveBeenCalled();
  });

  it("keeps the value a failed save did not store, and retries only that", async () => {
    const user = userEvent.setup();
    serveSetting();
    mocks.flag.putConfig.mockImplementationOnce(async () =>
      refuse(403, "forbidden", "You cannot change this flag."),
    );
    renderFlag(hyperlabThemeFlag.id);
    const editor = await screen.findByRole("textbox", { name: "JSON value" });
    fireEvent.change(editor, { target: { value: '{"palette":"sea"}' } });
    await user.type(screen.getByRole("textbox", { name: "Description" }), " v2");
    await user.click(button("Save changes"));

    expect(await screen.findByText("You cannot change this flag.")).toBeInTheDocument();
    expect(editor).toHaveValue('{"palette":"sea"}');
    await waitFor(() => expect(button("Save changes")).toBeEnabled());
    await user.click(button("Save changes"));
    await waitFor(() => expect(mocks.flag.putConfig).toHaveBeenCalledTimes(2));
    expect(jsonOf(mocks.flag.putConfig, 1)).toEqual({ value: { palette: "sea" } });
    expect(mocks.flag.put).toHaveBeenCalledTimes(1);
  });

  it("keeps an assignment's entered value when the experiment refuses it", async () => {
    const user = userEvent.setup();
    mocks.assignment.put.mockImplementationOnce(async () =>
      refuse(409, "experiment_not_ready", "Not ready", {
        issues: [{ code: "no_enabled_flag", blocking: true }],
      }),
    );
    renderFlag();
    await user.click(
      await screen.findByRole("button", { name: "Edit new-headline in Japan checkout headline" }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/is running/)).toBeInTheDocument();
    const value = within(dialog).getByRole("textbox", { name: "JSON value" });
    fireEvent.change(value, { target: { value: '{"label":"Order"}' } });
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await within(dialog).findByText("Your changes were not saved")).toBeInTheDocument();
    expect(value).toHaveValue('{"label":"Order"}');

    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.assignment.put.mock.calls[1]![0]).toEqual({
      param: { organizationSlug: "acme", assignmentId: hyperlabCheckoutAssignment.id },
      json: { enabled: true, payload: { label: "Order" } },
    });
  });
});
