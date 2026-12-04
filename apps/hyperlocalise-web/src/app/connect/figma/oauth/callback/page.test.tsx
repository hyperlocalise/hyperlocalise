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

import { render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import FigmaOAuthCallbackPage from "./page";

function renderAt(search: string, ok = true) {
  window.history.replaceState(null, "", `/connect/figma/oauth/callback${search}`);
  const fetchMock = vi.fn(async () => new Response(null, { status: ok ? 200 : 500 }));
  vi.stubGlobal("fetch", fetchMock);
  render(
    <IntlProvider locale="en">
      <FigmaOAuthCallbackPage />
    </IntlProvider>,
  );
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("FigmaOAuthCallbackPage", () => {
  it("saves the response and shows the connected state", async () => {
    const fetchMock = renderAt("?state=write_1&code=abc");
    expect(screen.getAllByText("Finishing sign-in…").length).toBeGreaterThan(0);
    expect((await screen.findAllByText("Figma is connected")).length).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/oauth/figma/handoff/complete",
      expect.objectContaining({ method: "POST" }),
    );
    expect(screen.getByRole("button", { name: "Close tab" })).toBeTruthy();
  });

  it("shows a cancelled state when access was denied", async () => {
    renderAt("?state=write_1&error=access_denied");
    expect((await screen.findAllByText("Connection cancelled")).length).toBeGreaterThan(0);
  });

  it("shows the error detail for other failures", async () => {
    renderAt("?state=write_1&error=server_error&error_description=Something%20broke");
    expect((await screen.findAllByText("Couldn't connect Figma")).length).toBeGreaterThan(0);
    expect(screen.getByText("Details: Something broke")).toBeTruthy();
  });

  it("fails when the response cannot be saved", async () => {
    renderAt("?state=write_1&code=abc", false);
    expect((await screen.findAllByText("Couldn't connect Figma")).length).toBeGreaterThan(0);
  });

  it("does not call the server without a response", async () => {
    const fetchMock = renderAt("");
    expect(await screen.findByText(/opened without a sign-in response/)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
