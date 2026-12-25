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
import type { ComponentProps } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { AddDomainDialog } from "./add-domain-dialog";
import {
  storyMarkets as markets,
  storyPendingDomain as pendingDomain,
  storyVerifiedDomain as linkedDomain,
} from "./adding-domains.fixture";

const api = {
  updateMarkets: vi.fn(),
  createLinkedDomain: vi.fn(),
  recommendMarkets: vi.fn(),
  verifyLinkedDomain: vi.fn(),
};

describe("AddDomainDialog edit locales", () => {
  it("saves from the markets checklist without the project step", async () => {
    api.updateMarkets.mockResolvedValue({
      linkedDomain: { ...linkedDomain, marketIds: ["france-fr", "germany-de"] },
    });
    const onComplete = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <IntlProvider locale="en">
        <AddDomainDialog
          open
          onOpenChange={onOpenChange}
          api={api}
          markets={markets}
          mode="edit"
          initialStep="markets"
          initialLinkedDomain={linkedDomain}
          initialSelectedMarketIds={["france-fr"]}
          onComplete={onComplete}
        />
      </IntlProvider>,
    );

    expect(screen.getByRole("heading", { name: "Edit locales" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue to project" })).not.toBeInTheDocument();
    expect(screen.queryByText("Domain details")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save markets" }));

    expect(api.updateMarkets).toHaveBeenCalledWith("ld_acme", {
      marketIds: ["france-fr"],
    });
    expect(onComplete).toHaveBeenCalled();
  });
});

describe("AddDomainDialog", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.createLinkedDomain.mockResolvedValue({ linkedDomain: pendingDomain });
    api.verifyLinkedDomain.mockResolvedValue({ linkedDomain });
    api.recommendMarkets.mockResolvedValue({
      marketRecommendations: {
        candidates: [
          {
            marketId: "france-fr",
            organicCount: 12,
            organicEtv: 8,
            top10Count: 1,
            hasOrganicVisibility: true,
          },
        ],
        recommended: [{ marketId: "france-fr" }],
      },
    });
  });

  function renderDialog(props: Partial<ComponentProps<typeof AddDomainDialog>> = {}) {
    const events = { onOpenChange: vi.fn(), onComplete: vi.fn(), onVerified: vi.fn() };
    render(
      <IntlProvider locale="en">
        <AddDomainDialog open api={api} markets={markets} {...events} {...props} />
      </IntlProvider>,
    );
    return { user: userEvent.setup(), ...events };
  }

  async function enterDomain(user: ReturnType<typeof userEvent.setup>, domain: string) {
    await user.type(screen.getByRole("textbox", { name: "Domain" }), domain);
    await user.click(screen.getByRole("button", { name: "Continue" }));
  }

  it("links a domain through every step", async () => {
    const { user, onOpenChange, onComplete } = renderDialog({
      projects: [{ id: "project_acme", name: "Acme Website" }],
    });

    await enterDomain(user, "https://Acme.com/");
    expect(await screen.findByRole("heading", { name: "Verify acme.com" })).toBeInTheDocument();
    expect(api.createLinkedDomain).toHaveBeenCalledWith({
      domain: "acme.com",
      marketIds: [],
    });

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByRole("heading", { name: "Choose research markets" }),
    ).toBeInTheDocument();
    expect(api.recommendMarkets).toHaveBeenCalledWith("ld_acme", {
      method: "dns_txt",
    });
    expect(screen.getByRole("checkbox", { name: /France/ })).toBeChecked();

    await user.click(screen.getByRole("button", { name: "Continue to project" }));
    await user.click(screen.getByRole("button", { name: /Use existing project/ }));
    await user.selectOptions(screen.getByRole("combobox"), "project_acme");
    await user.click(screen.getByRole("button", { name: /^Add/ }));

    await waitFor(() => expect(onComplete).toHaveBeenCalledWith(linkedDomain));
    expect(api.verifyLinkedDomain).toHaveBeenCalledWith("ld_acme", {
      method: "dns_txt",
      projectId: "project_acme",
      marketIds: ["france-fr"],
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("asks for a project before finishing with an existing one", async () => {
    const { user } = renderDialog({
      initialStep: "project",
      initialLinkedDomain: pendingDomain,
      initialSelectedMarketIds: ["france-fr"],
      projects: [{ id: "project_acme", name: "Acme Website" }],
    });
    await user.click(screen.getByRole("button", { name: /Use existing project/ }));
    await user.click(screen.getByRole("button", { name: /^Add/ }));

    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    expect(api.verifyLinkedDomain).not.toHaveBeenCalled();
  });

  it("refuses an invalid domain and one that is already linked", async () => {
    const { user } = renderDialog({
      existingDomains: [{ domainKey: "acme.com", status: "verified" }],
    });
    await enterDomain(user, "not a domain");
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();

    await user.clear(screen.getByRole("textbox", { name: "Domain" }));
    expect(screen.queryByText("Something went wrong")).not.toBeInTheDocument();
    await enterDomain(user, "acme.com");
    expect(await screen.findByText("Something went wrong")).toBeInTheDocument();
    expect(api.createLinkedDomain).not.toHaveBeenCalled();
  });

  it("opens a domain that turns out to be verified already", async () => {
    api.createLinkedDomain.mockResolvedValue({ linkedDomain });
    const { user, onOpenChange, onVerified } = renderDialog();
    await enterDomain(user, "acme.com");

    await waitFor(() => expect(onVerified).toHaveBeenCalledWith(linkedDomain));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("starts the claim from a link, and shows the reason when it fails", async () => {
    api.createLinkedDomain.mockRejectedValue(new Error("Claimed by another workspace"));
    renderDialog({ initialDomainSlug: "acme-com" });

    expect((await screen.findAllByText("Claimed by another workspace"))[0]).toBeInTheDocument();
    expect(api.createLinkedDomain).toHaveBeenCalledTimes(1);
    expect(api.createLinkedDomain).toHaveBeenCalledWith({
      domainSlug: "acme-com",
      marketIds: [],
    });
  });

  it("lets people pick markets when recommendations fail", async () => {
    api.recommendMarkets.mockRejectedValue(new Error("No data"));
    const { user } = renderDialog({ initialStep: "connect", initialLinkedDomain: pendingDomain });
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("No data")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox").length).toBeGreaterThan(1);
    expect(screen.getByRole("button", { name: "Continue to project" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /France/ }));
    expect(screen.getByRole("button", { name: "Continue to project" })).toBeEnabled();
  });
});
