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
import { describe, expect, it, vi } from "vite-plus/test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IntlProvider } from "react-intl";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getIntlShape } from "@/lib/app-i18n/intl";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: false, accessToken: null }),
}));

import { OnboardingWizard, workspaceSetupEntryPath } from "./onboarding-wizard";

const testIntl = getIntlShape("en");

describe("OnboardingWizard Accessibility", () => {
  it("renders Workspace name field with label", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        IntlProvider,
        { locale: "en", messages: testIntl.messages },
        React.createElement(TooltipProvider, {}, React.createElement(OnboardingWizard)),
      ),
    );

    expect(markup).toContain("Hyperlocalise logo");
    expect(markup).toContain("Create your workspace");
    expect(markup).toContain("Your workspace holds projects");
    expect(markup).toContain("Workspace name");
    expect(markup).toContain("/org/workspace");
    expect(markup).toContain('for="_R_');
    expect(markup).toContain('id="_R_');
    expect(markup).not.toContain("Cancel");
  });

  it("creates another workspace when given a way back", () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        IntlProvider,
        { locale: "en", messages: testIntl.messages },
        React.createElement(
          TooltipProvider,
          {},
          React.createElement(OnboardingWizard, { cancelHref: "/org/acme/dashboard" }),
        ),
      ),
    );

    expect(markup).toContain("Create another workspace");
    expect(markup).toContain('href="/org/acme/dashboard"');
  });

  it("opens a new workspace through the page that marks it active", () => {
    expect(workspaceSetupEntryPath("fernway")).toBe(
      "/auth/select-organization/fernway?returnTo=%2Fauth%2Fsetup%2Ffernway",
    );
  });
});
