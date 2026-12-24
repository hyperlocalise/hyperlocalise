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
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ProjectPeoplePanel } from "./project-people-panel";

const { client } = vi.hoisted(() => ({
  client: {
    projectGrant: {
      list: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
      accessPeople: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
      updateOwningTeamLocales: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
    },
  },
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client, loading: false }),
}));

afterEach(cleanup);

describe("ProjectPeoplePanel", () => {
  it("lets a saved language that is no longer a target be unchecked", async () => {
    const user = userEvent.setup();
    client.projectGrant.list.mockResolvedValue({
      owningTeam: { id: "team-1", name: "Core", slug: "core" },
      // de-DE was removed from the project's targets after it was saved here.
      owningTeamLocales: ["fr-FR", "de-DE"],
      targetLocales: ["fr-FR"],
      grants: [],
    });
    client.projectGrant.accessPeople.mockResolvedValue({ people: [] });
    client.projectGrant.updateOwningTeamLocales.mockResolvedValue({ owningTeamLocales: ["fr-FR"] });

    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <IntlProvider locale="en" messages={{}}>
          <ProjectPeoplePanel organizationSlug="acme" projectId="p1" />
        </IntlProvider>
      </QueryClientProvider>,
    );

    await user.click(await screen.findByRole("button", { name: "Change" }));
    await screen.findByRole("dialog", { name: "Owning team languages" });
    await user.click(screen.getByRole("checkbox", { name: "German (Germany) de-DE" }));
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(client.projectGrant.updateOwningTeamLocales).toHaveBeenCalledWith("acme", "p1", [
        "fr-FR",
      ]),
    );
  });
});
