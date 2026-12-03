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

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

import {
  FigmaOauthConsentContent,
  type FigmaConsentWorkspaceOption,
} from "./figma-oauth-consent-content";

const workspace = (
  overrides: Partial<FigmaConsentWorkspaceOption>,
): FigmaConsentWorkspaceOption => ({
  organizationId: "org_acme",
  organizationName: "Acme",
  organizationSlug: "acme",
  ...overrides,
});

function renderConsent(props: Partial<ComponentProps<typeof FigmaOauthConsentContent>>) {
  return render(
    <IntlProvider locale="en">
      <FigmaOauthConsentContent
        hasRequest
        workspaces={[]}
        defaultOrganizationId="org_acme"
        {...props}
      />
    </IntlProvider>,
  );
}

describe("FigmaOauthConsentContent", () => {
  it("shows the only workspace as a summary and posts its id", () => {
    const { container } = renderConsent({ workspaces: [workspace({})] });

    expect(screen.getByText("Connecting to")).toBeTruthy();
    expect(screen.getByText("Acme")).toBeTruthy();
    expect(screen.getByText("The plugin will be able to")).toBeTruthy();
    const input = container.querySelector<HTMLInputElement>('input[name="organizationId"]');
    expect(input?.value).toBe("org_acme");
    expect(screen.getByRole("button", { name: "Allow access" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Deny" }).getAttribute("formaction")).toBe(
      "/api/oauth/figma/deny",
    );
  });

  it("offers a picker with the current workspace selected first", () => {
    const { container } = renderConsent({
      workspaces: [
        workspace({
          organizationId: "org_beta",
          organizationName: "Beta",
          organizationSlug: "beta",
        }),
        workspace({}),
      ],
    });

    expect(screen.getByText("Workspace")).toBeTruthy();
    const input = container.querySelector<HTMLInputElement>('input[name="organizationId"]');
    expect(input?.value).toBe("org_acme");
  });

  it("explains who can connect when no workspace allows it", () => {
    renderConsent({ workspaces: [] });
    expect(screen.getByText(/You need to be an admin of a workspace/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow access" })).toBeNull();
  });

  it("explains an expired request without a form", () => {
    renderConsent({ hasRequest: false, workspaces: [workspace({})] });
    expect(screen.getByText(/missing or has expired/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow access" })).toBeNull();
  });
});
