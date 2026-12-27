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
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { prefetch } = vi.hoisted(() => ({ prefetch: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/en/org/acme/dashboard",
  useRouter: () => ({ prefetch }),
}));

import { setPageCodeLoader } from "@/lib/navigation/page-code";

import { OrgNavLink } from "./org-nav-link";

const wait = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

describe("OrgNavLink", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    prefetch.mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("fetches the whole page once the pointer rests on the link", () => {
    const loadCode = vi.fn();
    setPageCodeLoader(loadCode);
    render(<OrgNavLink href="/org/acme/projects">Projects</OrgNavLink>);
    fireEvent.pointerEnter(screen.getByRole("link"));
    expect(prefetch).not.toHaveBeenCalled();
    wait(100);
    expect(prefetch).toHaveBeenCalledExactlyOnceWith("/en/org/acme/projects", { kind: "full" });
    expect(loadCode).toHaveBeenCalledExactlyOnceWith("/en/org/acme/projects");
    setPageCodeLoader(undefined);
  });

  it("fetches nothing when the pointer only passes, or when the click comes first", () => {
    render(<OrgNavLink href="/org/acme/projects">Projects</OrgNavLink>);
    const link = screen.getByRole("link");
    fireEvent.pointerEnter(link);
    fireEvent.pointerLeave(link);
    wait(100);
    fireEvent.pointerEnter(link);
    fireEvent.click(link);
    wait(100);
    expect(prefetch).not.toHaveBeenCalled();
  });

  it("does not fetch ahead a page that reads data on the server", () => {
    render(<OrgNavLink href="/org/acme/settings/account">Account</OrgNavLink>);
    fireEvent.pointerEnter(screen.getByRole("link"));
    wait(100);
    expect(prefetch).not.toHaveBeenCalled();
  });

  it("still calls the handlers it was given", () => {
    const onPointerEnter = vi.fn();
    render(
      <OrgNavLink href="/org/acme/projects" onPointerEnter={onPointerEnter}>
        Projects
      </OrgNavLink>,
    );
    fireEvent.pointerEnter(screen.getByRole("link"));
    expect(onPointerEnter).toHaveBeenCalledOnce();
  });
});
