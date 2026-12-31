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
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { shell, asked, onEffect, prefetch, onFailure } = vi.hoisted(() => ({
  onFailure: vi.fn(),
  prefetch: vi.fn(),
  shell: { role: "admin" as string | null },
  asked: vi.fn(async (what: string) => what),
  onEffect: vi.fn(),
}));

vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ prefetch }),
}));
vi.mock("@/components/app-shell/store/app-shell-role-context", () => ({
  useAppShellRole: () => shell.role,
}));
vi.mock("@/components/app-shell/store/app-shell-session-context", () => ({
  useAppShellSession: () => ({ currentUser: { id: "user-1" } }),
}));
vi.mock("@/components/app-shell/store/app-shell-store-context", () => ({
  useAppShellStore: () => ({ workspaceFeatureFlags: { queriesBoard: false } }),
}));
vi.mock("../glossaries/_components/glossaries-page-content", () => ({
  GlossariesPageContent: function Page() {
    const sort = useSearchParams().get("sort");
    const ask = (what: string, options: object = {}) => ({
      queryKey: [what, "acme"],
      queryFn: () => asked(what),
      ...options,
    });
    const glossaries = useQuery(ask(`glossaries by ${sort}`));
    useQuery(ask("terms", { enabled: glossaries.isSuccess }));
    useQuery(ask("never", { enabled: false }));
    useQuery({ ...ask("other system"), queryKey: ["other system", "acme", "tms-live"] });
    useEffect(onEffect, []);
    return <p>glossaries</p>;
  },
}));
vi.mock("../dictionaries/_components/dictionaries-page-content", () => ({
  get DictionariesPageContent(): never {
    onFailure();
    throw new Error("Failed to load chunk");
  },
}));
vi.mock("../translation-memories/_components/translation-memories-page-content", () => ({
  TranslationMemoriesPageContent: () => {
    onFailure();
    throw new Error("Can't render");
  },
}));

import { loadPageAhead } from "@/lib/navigation/page-ahead";

import { PageAhead } from "./page-ahead";

const HREF = "/en/org/acme/glossaries?sort=name";

function show(
  queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } }),
) {
  const tree = (pathname: string) => (
    <QueryClientProvider client={queryClient}>
      <PathnameContext value={pathname}>
        <PageAhead />
        <p>on screen</p>
      </PathnameContext>
    </QueryClientProvider>
  );
  const { rerender } = render(tree("/en/org/acme/dashboard"));
  return { queryClient, moveTo: (pathname: string) => rerender(tree(pathname)) };
}

const pointAt = (href: string) => act(async () => loadPageAhead(href));
/** Long enough for a page to load its code, render and ask. */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 100)));

describe("PageAhead", () => {
  beforeEach(() => {
    asked.mockClear();
    onEffect.mockClear();
    onFailure.mockClear();
    prefetch.mockClear();
  });
  afterEach(() => {
    cleanup();
    shell.role = "admin";
  });

  it("loads the answer of the server, also for someone without a role", async () => {
    shell.role = null;
    show();
    await pointAt(HREF);
    expect(prefetch).toHaveBeenCalledExactlyOnceWith(HREF, { kind: "full" });
  });

  it("asks for what the page needs at its address, and then for what that leads to", async () => {
    const { queryClient } = show();
    await pointAt(HREF);
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(2));
    await settle();
    expect(asked.mock.calls.flat()).toEqual(["glossaries by name", "terms"]);
    expect(queryClient.getQueryData(["glossaries by name", "acme"])).toBe("glossaries by name");
  });

  it("shows nothing and runs none of the page's effects", async () => {
    show();
    await pointAt(HREF);
    await waitFor(() => expect(asked).toHaveBeenCalled());
    await settle();
    expect(document.body.textContent).toBe("on screen");
    expect(onEffect).not.toHaveBeenCalled();
  });

  it.each([
    ["whose code doesn't load", "/en/org/acme/dictionaries"],
    ["that can't render", "/en/org/acme/translation-memories"],
  ])("keeps what is on screen for a page %s", async (_, href) => {
    show();
    await pointAt(href);
    await waitFor(() => expect(onFailure).toHaveBeenCalled());
    await settle();
    expect(document.body.textContent).toBe("on screen");
    await pointAt(HREF);
    await waitFor(() => expect(asked).toHaveBeenCalledWith("glossaries by name"));
  });

  it("leaves alone what the browser has", async () => {
    const { queryClient } = show();
    for (const what of ["glossaries by name", "terms"]) {
      queryClient.setQueryData([what, "acme"], "kept", { updatedAt: 1 });
    }
    await pointAt(HREF);
    await settle();
    expect(asked).not.toHaveBeenCalled();
  });

  it("stops once someone has moved", async () => {
    const answer = Promise.withResolvers<string>();
    asked.mockImplementationOnce(() => answer.promise);
    const { moveTo } = show();
    await pointAt(HREF);
    await waitFor(() => expect(asked).toHaveBeenCalledOnce());
    moveTo("/en/org/acme/projects");
    answer.resolve("late");
    await settle();
    expect(asked).toHaveBeenCalledOnce();
  });

  it("asks for nothing when the person saves data, or has no role", async () => {
    Object.defineProperty(navigator, "connection", {
      value: { saveData: true },
      configurable: true,
    });
    show();
    await pointAt(HREF);
    await settle();
    Reflect.deleteProperty(navigator, "connection");
    cleanup();
    shell.role = null;
    show();
    await pointAt(HREF);
    await settle();
    expect(asked).not.toHaveBeenCalled();
  });
});
