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
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { pageOpening, requestFailed } from "@/lib/connection/connection-events";
import type { EditsState } from "@/lib/harmonia/harmonia-client";

import { buildOrganizationPath } from "../navigation-config";
import {
  AppConnectionSign,
  ConnectionGate,
  ConnectionLostPage,
  ConnectionProvider,
} from "./connection-provider";

const reach = vi.hoisted(() => ({
  reachApp: vi.fn(async () => true),
  reachInternet: vi.fn(async () => true),
}));
vi.mock("@/lib/connection/reach", () => reach);
const next = vi.hoisted(() => ({ isOffline: false, replace: vi.fn() }));
vi.mock("next/offline", () => ({ useOffline: () => next.isOffline }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/en/org/acme/projects",
  useRouter: () => ({ replace: next.replace }),
}));
const live = vi.hoisted(() => ({ show: (_state: unknown) => {}, reads: null as unknown }));
vi.mock("@/lib/harmonia/harmonia-provider", () => ({ useHarmoniaReads: () => live.reads }));

let queryClient: QueryClient;
const wake = vi.fn();
const editsAre = (state: { connection: EditsState["connection"]; count: number }) =>
  act(() =>
    live.show({
      connection: state.connection,
      pending: Array.from({ length: state.count }),
      rejected: [],
    }),
  );
const sign = () => screen.queryByRole("button", { expanded: false })?.textContent ?? null;
const show = () =>
  render(
    <IntlProvider locale="en">
      <QueryClientProvider client={queryClient}>
        <ConnectionProvider>
          <AppConnectionSign />
          <ConnectionGate
            navigationGroups={[
              {
                items: [
                  {
                    label: "Jobs",
                    href: buildOrganizationPath("acme", "jobs"),
                    icon: () => null,
                  } as never,
                ],
              },
            ]}
          >
            <input aria-label="Typed" defaultValue="Bonjour" />
          </ConnectionGate>
        </ConnectionProvider>
      </QueryClientProvider>
    </IntlProvider>,
  );
const fails = async () => {
  reach.reachApp.mockResolvedValue(false);
  await act(async () => requestFailed());
};

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  live.reads = null;
  next.isOffline = false;
  reach.reachApp.mockResolvedValue(true);
  reach.reachInternet.mockResolvedValue(true);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
});
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("ConnectionProvider", () => {
  it("blames us when a request fails while the internet works", async () => {
    show();
    expect(sign()).toBeNull();
    await fails();
    expect(sign()).toBe("Hyperlocalise isn't answering");
  });

  it("counts the edits this browser keeps, and wakes the live connection afterwards", async () => {
    live.reads = {
      canEditQueries: () => false,
      wake,
      watchEdits: (listener: typeof live.show) => {
        live.show = listener;
        return () => {};
      },
    };
    reach.reachInternet.mockResolvedValue(false);
    show();
    editsAre({ connection: "online", count: 0 });
    await fails();
    editsAre({ connection: "offline", count: 2 });
    expect(sign()).toBe("You're offline2 edits kept here");

    reach.reachApp.mockResolvedValue(true);
    await act(async () => void window.dispatchEvent(new Event("online")));
    expect(wake).toHaveBeenCalledOnce();
    expect(sign()).toBe("Back onlineSending 2 edits");
    editsAre({ connection: "online", count: 0 });
    expect(sign()).toBe("Back online2 edits sent");
  });

  it("does not count a setting that waits as an edit", async () => {
    show();
    onlineManager.setOnline(false);
    reach.reachInternet.mockResolvedValue(false);
    await act(async () => {
      void queryClient
        .getMutationCache()
        .build(queryClient, { mutationFn: async () => {}, meta: { isPersonsWork: false } })
        .execute(undefined);
    });
    await fails();
    expect(sign()).toBe("You're offline");
    const closing = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(false);
  });

  it("warns about changes that only the tab has, and before the tab closes", async () => {
    show();
    const closing = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    onlineManager.setOnline(false);
    reach.reachInternet.mockResolvedValue(false);
    await fails();
    expect(closing()).toBe(false);
    await act(async () => {
      const mutation = queryClient
        .getMutationCache()
        .build(queryClient, { mutationFn: async () => "saved" });
      void mutation.execute(undefined);
    });
    expect(sign()).toBe("You're offline1 edit only in this tab");
    expect(closing()).toBe(true);
  });

  it("loads what failed once we answer again", async () => {
    show();
    const load = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue("jobs");
    const { QueryObserver } = await import("@tanstack/react-query");
    const stop = new QueryObserver(queryClient, { queryKey: ["jobs"], queryFn: load }).subscribe(
      () => {},
    );
    await fails();
    expect(load).toHaveBeenCalledOnce();
    reach.reachApp.mockResolvedValue(true);
    await act(async () => requestFailed());
    expect(load).toHaveBeenCalledTimes(2);
    stop();
  });

  it("covers the page while another can't open, and gives it back as it was", async () => {
    next.isOffline = true;
    reach.reachApp.mockResolvedValue(false);
    reach.reachInternet.mockResolvedValue(false);
    show();
    fireEvent.change(screen.getByLabelText("Typed"), { target: { value: "Salut" } });
    await fails();
    expect(screen.queryByRole("heading")).toBeNull();
    act(() => pageOpening("/en/org/acme/jobs"));
    expect(screen.getByRole("heading").textContent).toBe("Jobs needs the internet");
    fireEvent.click(screen.getByRole("button", { name: "Back to where I was" }));
    expect(next.replace).toHaveBeenCalledOnce();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Typed").value).toBe("Salut");
  });

  it("explains a page that failed because of the connection, and opens it later", async () => {
    const onBack = vi.fn();
    reach.reachApp.mockResolvedValue(false);
    await act(async () =>
      render(
        <IntlProvider locale="en">
          <QueryClientProvider client={queryClient}>
            <ConnectionProvider>
              <ConnectionLostPage onBack={onBack} otherwise="Something went wrong" />
            </ConnectionProvider>
          </QueryClientProvider>
        </IntlProvider>,
      ),
    );
    expect(screen.getByRole("heading").textContent).toBe("Hyperlocalise isn't answering");
    reach.reachApp.mockResolvedValue(true);
    await act(async () => requestFailed());
    expect(onBack).toHaveBeenCalledOnce();
    expect(screen.getByText("Something went wrong")).toBeTruthy();
  });
});
