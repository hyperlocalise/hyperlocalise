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
import type { ReactElement } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { OtaDelivery } from "@/lib/ota/delivery";
import { requestsAffectedByTurningOff } from "@/packages/releases/delivering-languages/language-delivery";

import {
  WorkspaceDistributionDelivery,
  WorkspaceLanguageMapping,
} from "./workspace-distribution-delivery";
import { loaded } from "@/packages/releases/browsing-distributions/release-load.fixture";
import { nextReleaseFixture } from "@/packages/releases/reviewing-releases/release-review.fixture";
import { liveDistribution } from "@/packages/releases/browsing-distributions/distribution.fixture";
import { deliveryFixture } from "@/packages/releases/delivering-languages/distribution-delivery.fixture";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  patchLocale: vi.fn(),
  saveMapping: vi.fn(),
  deleteMapping: vi.fn(),
  impact: vi.fn(),
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}));

vi.mock("sonner", () => ({ toast: mocks.toast }));
vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: {
            ":projectId": {
              "ota-distributions": {
                ":distributionId": {
                  delivery: { $get: mocks.get },
                  impact: { $get: mocks.impact },
                  locales: { ":locale": { $patch: mocks.patchLocale } },
                  "language-mapping": {
                    $post: mocks.saveMapping,
                    ":alias": { $delete: mocks.deleteMapping },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
}));

const scope = { organizationSlug: "acme", projectId: "project_1" };
const onChanged = vi.fn(async () => undefined);
const onOpenSettings = vi.fn();

function ok(body: unknown) {
  return { ok: true, status: 200, json: async () => body };
}

function refused(status: number, error: string, message: string) {
  return { ok: false, status, json: async () => ({ error, message }) };
}

function show(ui: ReactElement, delivery: OtaDelivery = deliveryFixture) {
  mocks.get.mockResolvedValue(ok({ delivery }));
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        {ui}
      </IntlProvider>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

function showDelivery(options: { delivery?: OtaDelivery; canEdit?: boolean } = {}) {
  return show(
    <WorkspaceDistributionDelivery
      scope={scope}
      distribution={liveDistribution}
      canEdit={options.canEdit ?? true}
      next={loaded(nextReleaseFixture)}
      renderEditorLink={(locale) => <a href={`#editor-${locale}`} />}
      mappingLink={<a href="#mapping" />}
      onChanged={onChanged}
    />,
    options.delivery,
  );
}

function showMapping(delivery?: OtaDelivery) {
  return show(
    <WorkspaceLanguageMapping
      scope={scope}
      distribution={liveDistribution}
      canEdit
      onOpenSettings={onOpenSettings}
      onReview={vi.fn()}
      onChanged={onChanged}
    />,
    delivery,
  );
}

const frenchSwitch = () => screen.getByRole("switch", { name: /Apps can load French/ });

beforeEach(() => {
  vi.resetAllMocks();
  onChanged.mockResolvedValue(undefined);
  mocks.impact.mockResolvedValue(
    ok({
      impact: {
        live: null,
        experiments: [
          { id: "exp_1", name: "Checkout copy", status: "active", variantKeys: ["treatment"] },
        ],
      },
    }),
  );
});

describe("DistributionDelivery", () => {
  it("shows what turning a language off changes, restores it on failure, and retries", async () => {
    const user = showDelivery();
    expect(await screen.findByText("3 of 4 on")).toBeInTheDocument();
    mocks.patchLocale.mockResolvedValueOnce(
      refused(502, "availability_not_applied", "The manifest could not be updated."),
    );
    await user.click(frenchSwitch());
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText(/^fr-FR will get the strings bundled/)).toBeInTheDocument();
    expect(await dialog.findByText(/Checkout copy/)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: /^Turn off French/ }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("is still on");
    expect(alert).toHaveTextContent("The manifest could not be updated.");
    expect(frenchSwitch()).toBeChecked();

    mocks.patchLocale.mockResolvedValueOnce(
      ok({
        delivery: {
          ...deliveryFixture,
          locales: deliveryFixture.locales.map((item) =>
            item.locale === "fr-FR" ? { ...item, isEnabled: false } : item,
          ),
        },
        appliedToLiveRelease: true,
        cachePurge: "purged",
      }),
    );
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText(/^Apps stop loading French .*after their next refresh\.$/),
    ).toBeInTheDocument();
    expect(screen.getByText("Saved", { selector: "[data-slot=done-mark]" })).toBeInTheDocument();
    expect(mocks.patchLocale).toHaveBeenLastCalledWith({
      param: { ...scope, distributionId: "dist_1", locale: "fr-FR" },
      json: { enabled: false },
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not claim the old setting is live when no answer came back", async () => {
    const user = showDelivery();
    mocks.patchLocale.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await user.click(await screen.findByRole("switch", { name: /Apps can load Japanese/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't confirm the change");
    expect(onChanged).toHaveBeenCalled();
  });

  it("keeps the last language that is on", async () => {
    showDelivery({
      delivery: {
        ...deliveryFixture,
        locales: deliveryFixture.locales.map((item) => ({
          ...item,
          isEnabled: item.locale === "fr-FR",
        })),
      },
    });
    expect(await screen.findByText("Required")).toBeInTheDocument();
    expect(frenchSwitch()).toHaveAttribute("aria-disabled", "true");
  });

  it("keeps the only live language on until another one is released", async () => {
    showDelivery({
      delivery: {
        ...deliveryFixture,
        locales: deliveryFixture.locales
          .filter((item) => item.locale === "fr-FR" || item.locale === "es-ES")
          .map((item) => ({ ...item, isInLiveRelease: item.locale === "fr-FR" })),
      },
    });
    expect(await screen.findByText(/Release another language before/)).toBeInTheDocument();
    expect(frenchSwitch()).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("switch", { name: /Spanish/ })).not.toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("keeps the language of a distribution that has only one", async () => {
    showDelivery({
      delivery: {
        ...deliveryFixture,
        locales: deliveryFixture.locales.filter((item) => item.locale === "fr-FR"),
      },
    });
    expect(await screen.findByText("Required")).toBeInTheDocument();
    expect(frenchSwitch()).toHaveAttribute("aria-disabled", "true");
  });

  it("saves a display name and says apps do not get it yet", async () => {
    const user = showDelivery();
    mocks.patchLocale.mockResolvedValue(
      ok({ delivery: deliveryFixture, appliedToLiveRelease: false, cachePurge: null }),
    );
    await user.click(await screen.findByRole("button", { name: /^Actions for Spanish/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Edit display name" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/Apps do not receive display names yet/)).toBeInTheDocument();
    await user.type(dialog.getByLabelText("Display name"), "Español");
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mocks.patchLocale).toHaveBeenCalledWith(
      expect.objectContaining({ json: { displayName: "Español" } }),
    );
  });

  it("offers no changes to people who can only view", async () => {
    showDelivery({ canEdit: false });
    expect(await screen.findByText("3 of 4 on")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Actions for/ })).not.toBeInTheDocument();
  });

  it("lists mapped requests and what they get next", () => {
    expect(requestsAffectedByTurningOff(deliveryFixture, "es-ES")).toEqual([
      { requested: "es-ES", locale: null },
      { requested: "es", locale: null },
      { requested: "es-419", locale: null },
      { requested: "es_419", locale: null },
    ]);
  });
});

describe("LanguageMapping", () => {
  async function testLocale(user: ReturnType<typeof userEvent.setup>, code: string) {
    const field = await screen.findByLabelText("Requested locale");
    await user.clear(field);
    await user.type(field, code);
    await user.click(screen.getByRole("button", { name: "Test locale" }));
    return within(screen.getByRole("region", { name: "Test a locale" }));
  }

  it("tests a pending rule, a rule whose language is off, and a locale with no match", async () => {
    const user = showMapping();
    expect(await screen.findByText("1 mapping change is waiting for a release")).toBeVisible();

    let tester = await testLocale(user, "wo");
    expect(tester.getByText("No language matches")).toBeInTheDocument();
    expect(tester.getByText("Matched by a mapping rule")).toBeInTheDocument();

    tester = await testLocale(user, "ain");
    expect(tester.getAllByText("The rule points to ja-JP, which is off.")).toHaveLength(2);

    tester = await testLocale(user, "de");
    expect(tester.getAllByText("Bundled strings, if the app has them")).toHaveLength(2);
  });

  it("turns a duplicate into an edit of the rule it matches", async () => {
    const user = showMapping();
    await user.click(await screen.findByRole("button", { name: "Add mapping" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByRole("textbox", { name: "App requests" }), "ES_419");
    await user.click(dialog.getByRole("button", { name: /^Use translations from/ }));
    await user.click(await screen.findByRole("option", { name: /fr-FR/ }));
    await user.click(dialog.getByRole("button", { name: "Save" }));
    expect(dialog.getByText(/ES_419 matches the existing rule for es-419/)).toBeInTheDocument();
    expect(mocks.saveMapping).not.toHaveBeenCalled();

    await user.click(dialog.getByRole("button", { name: "Edit existing" }));
    const edit = within(await screen.findByRole("dialog", { name: "Edit language mapping" }));
    expect(edit.getByRole("textbox", { name: "App requests" })).toHaveValue("es-419");
    mocks.saveMapping.mockResolvedValueOnce(refused(500, "internal_error", "Try later."));
    await user.click(edit.getByRole("button", { name: "Save" }));
    expect(await edit.findByText("Try later.")).toBeInTheDocument();
    mocks.saveMapping.mockResolvedValueOnce(ok({ delivery: deliveryFixture }));
    await user.click(edit.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mocks.saveMapping).toHaveBeenLastCalledWith({
      param: { ...scope, distributionId: "dist_1" },
      json: { alias: "es-419", target: "es-ES", replaces: "es-419" },
    });
  });

  it("explains a rule whose language was removed", async () => {
    const user = showMapping({
      ...deliveryFixture,
      mappings: [
        {
          alias: "pt-PT",
          target: "pt-BR",
          status: "unmatched",
          isTargetEnabled: false,
          overridesExportCode: null,
        },
      ],
    });
    expect(await screen.findByText("Target missing")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit mapping for pt-PT" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/add pt-BR back in Settings/)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Open Settings" }));
    expect(onOpenSettings).toHaveBeenCalled();
  });

  /** What the server answers once es-419, which is live, is removed. */
  const withoutRule: OtaDelivery = {
    ...deliveryFixture,
    next: { ...deliveryFixture.next, languageMapping: { ain: "ja-JP", wo: "fr-FR" } },
    mappings: deliveryFixture.mappings.filter(({ alias }) => alias !== "es-419"),
    removedMappings: [{ alias: "es-419", target: "es-ES" }],
  };

  it("removes a rule at once, says what apps get next, and takes it back", async () => {
    const user = showMapping();
    mocks.deleteMapping.mockResolvedValue(ok({ delivery: withoutRule }));
    await user.click(await screen.findByRole("button", { name: "Remove mapping for es-419" }));
    expect(await screen.findByText("Removed")).toBeInTheDocument();
    expect(mocks.deleteMapping).toHaveBeenCalledWith({
      param: { ...scope, distributionId: "dist_1", alias: "es-419" },
    });
    expect(screen.getAllByRole("rowheader", { name: /es-419/ })).toHaveLength(1);
    // es-419 still reaches Spanish through its base language.
    expect(screen.getByText(/^After the next release, .* get Spanish/)).toBeInTheDocument();

    mocks.saveMapping.mockResolvedValue(ok({ delivery: deliveryFixture }));
    await user.click(screen.getByRole("button", { name: "Undo removing the mapping for es-419" }));
    expect(await screen.findByText("Restored")).toBeInTheDocument();
    expect(mocks.saveMapping).toHaveBeenLastCalledWith({
      param: { ...scope, distributionId: "dist_1" },
      json: { alias: "es-419", target: "es-ES" },
    });
  });

  it("still offers Undo when people come back before the next release", async () => {
    const user = showMapping(withoutRule);
    mocks.saveMapping.mockResolvedValue(refused(500, "internal_error", "Try later."));
    await user.click(
      await screen.findByRole("button", { name: "Undo removing the mapping for es-419" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Try later.");
  });

  it("offers no Undo for a rule whose language left the distribution", async () => {
    showMapping({ ...withoutRule, removedMappings: [{ alias: "pt-PT", target: "pt-BR" }] });
    expect(await screen.findByText("Live until next release")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Undo/ })).not.toBeInTheDocument();
  });
});
