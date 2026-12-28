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
import { act, cleanup, render, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const { pathnameMock, committed } = vi.hoisted(() => ({
  pathnameMock: vi.fn<() => string>(),
  committed: [] as string[],
}));

vi.mock("next/navigation", () => ({ usePathname: pathnameMock }));
vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    // Keeps the class that React would read as it commits.
    ViewTransition: ({ children, update }: { children: ReactNode; update: string }) => {
      react.useLayoutEffect(() => {
        committed.push(update);
      });
      return children;
    },
  };
});

import { PageTransition, useIsJustOpened } from "./page-transition";

const PROJECTS = "/en/org/acme/projects";
const EDITOR = "/en/org/acme/projects/p1/files/content-editor";

function open(from: string, to: string) {
  pathnameMock.mockReturnValue(from);
  const view = render(<PageTransition>page</PageTransition>);
  committed.length = 0;
  pathnameMock.mockReturnValue(to);
  act(() => view.rerender(<PageTransition>next</PageTransition>));
  return view;
}

describe("PageTransition", () => {
  afterEach(cleanup);

  it("fades to a new address once, and not for what changes on that page later", () => {
    const view = open(PROJECTS, "/en/org/acme/issues");
    expect(committed).toEqual(["page-fade", "none"]);

    committed.length = 0;
    view.rerender(<PageTransition>filtered</PageTransition>);
    expect(committed).toEqual(["none"]);
  });

  it.each([
    ["the same page", PROJECTS, PROJECTS],
    ["opening the content editor", PROJECTS, EDITOR],
    ["leaving the content editor", EDITOR, PROJECTS],
  ])("does not fade for %s", (_, from, to) => {
    open(from, to);
    expect(committed).not.toContain("page-fade");
  });
});

describe("useIsJustOpened", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("is true for the first moment of a new address only", () => {
    vi.useFakeTimers();
    pathnameMock.mockReturnValue(PROJECTS);
    const { result, rerender } = renderHook(() => useIsJustOpened());
    expect(result.current).toBe(false);

    pathnameMock.mockReturnValue("/en/org/acme/issues");
    rerender();
    expect(result.current).toBe(true);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe(false);
  });
});
