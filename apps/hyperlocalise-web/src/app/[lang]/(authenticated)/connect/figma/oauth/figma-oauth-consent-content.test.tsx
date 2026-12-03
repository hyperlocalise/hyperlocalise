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
import type { ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("next/link", () => ({
  default: ({ href, ...props }: ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props} />
  ),
}));
vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import {
  FigmaOauthConsentContent,
  type FigmaConsentConnectionOption,
} from "./figma-oauth-consent-content";

const connection = (
  overrides: Partial<FigmaConsentConnectionOption>,
): FigmaConsentConnectionOption => ({
  connectionId: "conn_1",
  displayName: "Design team",
  enabled: true,
  organizationName: "Acme",
  organizationSlug: "acme",
  ...overrides,
});

function renderConsent(props: Partial<ComponentProps<typeof FigmaOauthConsentContent>>) {
  return render(
    <IntlProvider locale="en">
      <FigmaOauthConsentContent
        hasRequest
        connections={[]}
        defaultOrganizationSlug="acme"
        {...props}
      />
    </IntlProvider>,
  );
}

describe("FigmaOauthConsentContent", () => {
  it("shows the only connection as a summary and posts its id", () => {
    const { container } = renderConsent({ connections: [connection({})] });

    expect(screen.getByText("Connecting through")).toBeTruthy();
    expect(screen.getByText("Acme")).toBeTruthy();
    expect(screen.getByText("Design team")).toBeTruthy();
    expect(screen.getByText("The plugin will be able to")).toBeTruthy();
    const input = container.querySelector<HTMLInputElement>('input[name="connectionId"]');
    expect(input?.value).toBe("conn_1");
    expect(screen.getByRole("button", { name: "Allow access" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Deny" }).getAttribute("formaction")).toBe(
      "/api/oauth/figma/deny",
    );
  });

  it("offers a picker with the current workspace first and notes turned-off connections", () => {
    const { container } = renderConsent({
      connections: [
        connection({ connectionId: "other", organizationName: "Beta", organizationSlug: "beta" }),
        connection({ connectionId: "mine" }),
        connection({ connectionId: "off", enabled: false }),
      ],
    });

    expect(screen.getByText("Connect through")).toBeTruthy();
    const input = container.querySelector<HTMLInputElement>('input[name="connectionId"]');
    expect(input?.value).toBe("mine");
    expect(screen.getByText(/1 connection is turned off/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Manage connections" }).getAttribute("href")).toBe(
      "/org/acme/integrations",
    );
  });

  it("points to Integrations when no connection exists", () => {
    renderConsent({ connections: [] });
    expect(screen.getByText(/No workspace has a Figma connection yet/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open Integrations" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow access" })).toBeNull();
  });

  it("says so when every connection is turned off", () => {
    renderConsent({ connections: [connection({ enabled: false })] });
    expect(screen.getByText(/Your Figma connections are turned off/)).toBeTruthy();
  });

  it("explains an expired request without a form", () => {
    renderConsent({ hasRequest: false, connections: [connection({})] });
    expect(screen.getByText(/missing or has expired/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow access" })).toBeNull();
  });
});
