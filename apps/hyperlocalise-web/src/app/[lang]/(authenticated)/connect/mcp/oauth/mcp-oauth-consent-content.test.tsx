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

import { McpOauthConsentContent } from "./mcp-oauth-consent-content";

const acme = { organizationId: "org_acme", organizationName: "Acme" };
const beta = { organizationId: "org_beta", organizationName: "Beta" };

function renderConsent(props: Partial<ComponentProps<typeof McpOauthConsentContent>> = {}) {
  const { container } = render(
    <IntlProvider locale="en">
      <McpOauthConsentContent
        request={{
          clientName: "Claude",
          returnHost: "claude.ai",
          allowAction: "/mcp/consent?state=1",
          denyAction: "/mcp/deny?state=1",
        }}
        workspaces={[acme, beta]}
        defaultOrganizationId="org_beta"
        {...props}
      />
    </IntlProvider>,
  );
  return {
    form: container.querySelector("form"),
    organizationId: container.querySelector<HTMLInputElement>('input[name="organizationId"]')
      ?.value,
  };
}

describe("McpOauthConsentContent", () => {
  it("offers a picker that starts on the current workspace", () => {
    const { form, organizationId } = renderConsent();

    expect(screen.getByRole("heading", { name: "Connect Claude to Hyperlocalise" })).toBeTruthy();
    expect(screen.getByText("Workspace")).toBeTruthy();
    expect(organizationId).toBe("org_beta");
    expect(form?.getAttribute("action")).toBe("/mcp/consent?state=1");
    expect(screen.getByRole("button", { name: "Deny" }).getAttribute("formaction")).toBe(
      "/mcp/deny?state=1",
    );
    expect(screen.getByText("You will go back to claude.ai")).toBeTruthy();
  });

  it("names the only workspace", () => {
    const { organizationId } = renderConsent({ workspaces: [acme] });

    expect(screen.getByText("Connecting to")).toBeTruthy();
    expect(screen.getByText("Acme")).toBeTruthy();
    expect(organizationId).toBe("org_acme");
  });

  it("only offers the way back without a workspace", () => {
    const { form } = renderConsent({ workspaces: [] });

    expect(screen.getByText(/You have no workspace/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow access" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Deny" })).toBeNull();
    expect(screen.getByRole("button", { name: "Go back to claude.ai" })).toBeTruthy();
    expect(form?.getAttribute("action")).toBe("/mcp/deny?state=1");
  });

  it("explains an expired request without a form", () => {
    const { form } = renderConsent({ request: null, workspaces: [] });

    expect(screen.getByText(/missing or has expired/)).toBeTruthy();
    expect(form).toBeNull();
  });
});
