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
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({ list: vi.fn(), disconnect: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { connectedAgent: mocks }, loading: false }),
}));

import { ConnectedAgentsSection } from "./connected-agents-section";

const laptop = {
  id: "agent_1",
  name: "Claude Code",
  host: "claude.ai",
  connectedAt: "2026-12-28T09:00:00.000Z",
  lastUsedAt: "2026-12-29T09:00:00.000Z",
};
const unnamed = { ...laptop, id: "agent_2", name: null, host: "agents.example", lastUsedAt: null };

beforeEach(() => {
  mocks.list.mockReset().mockResolvedValue([laptop, unnamed]);
  mocks.disconnect.mockReset().mockResolvedValue(undefined);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <ConnectedAgentsSection organizationSlug="acme" />
      </IntlProvider>
    </QueryClientProvider>,
  );
});

async function confirmDisconnect(name: string) {
  await userEvent.click(await screen.findByRole("button", { name: `Disconnect ${name}` }));
  const dialog = within(await screen.findByRole("alertdialog"));
  await userEvent.click(dialog.getByRole("button", { name: `Disconnect ${name}` }));
}

it("shows each agent's name and address, and when it was used", async () => {
  const rows = await screen.findAllByRole("listitem");
  expect(rows).toHaveLength(2);
  expect(rows[0]!.textContent).toMatch(/Claude Code.*claude\.ai.*Connected.*Last used/);
  expect(rows[1]!.textContent).toMatch(/Unknown agent.*agents\.example.*Connected/);
  expect(rows[1]!.textContent).not.toContain("Last used");
});

it("disconnects only the agent that was confirmed", async () => {
  await confirmDisconnect("Claude Code");

  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  expect(mocks.disconnect.mock.calls).toEqual([["acme", "agent_1"]]);
  expect(screen.getByText("Disconnected")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Disconnect Claude Code" })).toBeNull();
  expect(screen.getByRole("button", { name: "Disconnect Unknown agent" })).toBeTruthy();
});

it("keeps the question open when the agent could not be disconnected", async () => {
  mocks.disconnect.mockRejectedValue(new Error("offline"));
  await confirmDisconnect("Claude Code");

  expect(await screen.findByText("Couldn't disconnect Claude Code")).toBeTruthy();
  expect(screen.getByRole("alertdialog")).toBeTruthy();
});
