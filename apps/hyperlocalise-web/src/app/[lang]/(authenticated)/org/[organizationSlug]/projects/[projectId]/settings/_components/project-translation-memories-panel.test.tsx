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
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ProjectTranslationMemoriesPanel } from "./project-translation-memories-panel";

const { client } = vi.hoisted(() => ({
  client: {
    memory: {
      projects: {
        list: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
        listForProject: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
      },
      entries: { promoteFromProject: vi.fn<(...args: unknown[]) => Promise<unknown>>() },
    },
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en/org/acme/projects/p1/settings",
  useRouter: () => ({ prefetch: () => {} }),
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client, loading: false }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function openPromoteDialog() {
  client.memory.projects.listForProject.mockResolvedValue({
    attachments: [
      {
        memoryId: "tm_master",
        memoryName: "Brand master TM",
        source: "native",
        status: "active",
        priority: 0,
        writable: false,
        role: "master",
        autoPromote: false,
        pendingPromotionCount: 2,
        matchPenalty: 0,
      },
    ],
  });
  client.memory.projects.list.mockResolvedValue({ projects: [] });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <IntlProvider locale="en" messages={{}}>
        <ProjectTranslationMemoriesPanel organizationSlug="acme" projectId="p1" canManage />
      </IntlProvider>
    </QueryClientProvider>,
  );
  await userEvent.click(await screen.findByRole("button", { name: "Promote now" }));
  const confirm = within(await screen.findByRole("alertdialog")).getByRole<HTMLButtonElement>(
    "button",
    { name: "Promote now" },
  );
  await waitFor(() => expect(confirm.disabled).toBe(false));
  return confirm;
}

describe("ProjectTranslationMemoriesPanel", () => {
  it("promotes once when the confirm button is double-clicked", async () => {
    client.memory.entries.promoteFromProject.mockReturnValue(new Promise(() => {}));
    const confirm = await openPromoteDialog();

    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() => expect(confirm.getAttribute("aria-busy")).toBe("true"));
    expect(client.memory.entries.promoteFromProject).toHaveBeenCalledTimes(1);
  });

  it("can promote again after a failure", async () => {
    client.memory.entries.promoteFromProject.mockRejectedValue(new Error("offline"));
    const confirm = await openPromoteDialog();

    fireEvent.click(confirm);
    await waitFor(() => expect(client.memory.entries.promoteFromProject).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(confirm.hasAttribute("aria-busy")).toBe(false));
    fireEvent.click(confirm);

    await waitFor(() => expect(client.memory.entries.promoteFromProject).toHaveBeenCalledTimes(2));
  });
});
