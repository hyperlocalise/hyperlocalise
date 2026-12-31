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

vi.mock("next/navigation", () => ({
  usePathname: () => "/en/org/acme/dashboard",
}));

import { addPageLoader } from "@/lib/navigation/page-ahead";

import { OrgNavLink } from "./org-nav-link";

const wait = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

const load = vi.fn();
let removeLoader = () => {};

describe("OrgNavLink", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    load.mockClear();
    removeLoader = addPageLoader(load);
  });
  afterEach(() => {
    cleanup();
    removeLoader();
    vi.useRealTimers();
  });

  it("fetches the whole page once the pointer rests on the link", () => {
    render(<OrgNavLink href="/org/acme/projects">Projects</OrgNavLink>);
    fireEvent.pointerEnter(screen.getByRole("link"));
    expect(load).not.toHaveBeenCalled();
    wait(100);
    expect(load).toHaveBeenCalledExactlyOnceWith("/en/org/acme/projects");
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
    expect(load).not.toHaveBeenCalled();
  });

  it("does not fetch ahead a page that reads data on the server", () => {
    render(<OrgNavLink href="/org/acme/settings/account">Account</OrgNavLink>);
    fireEvent.pointerEnter(screen.getByRole("link"));
    wait(100);
    expect(load).not.toHaveBeenCalled();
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
