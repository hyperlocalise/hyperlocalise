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

import { act, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { LocalisationAuditResultPage } from "./localisation-audit-result-page";
import {
  createRunningAudit,
  createSucceededAudit,
  localisationAuditRelatedScores,
  localisationAuditStanding,
} from "./localisation-audit.fixture";

vi.mock("@workos-inc/authkit-nextjs/components", () => ({
  useAuth: () => ({ user: null, loading: false, featureFlags: {} }),
}));

vi.mock("@/lib/analytics/client", () => ({
  clientAnalytics: { track: vi.fn() },
}));

vi.mock("@/lib/analytics/posthog-client", () => ({
  capturePostHogClientEvent: vi.fn(),
  capturePostHogClientException: vi.fn(),
}));

const { refreshMock, routerMock } = vi.hoisted(() => {
  const refreshMock = vi.fn();
  return { refreshMock, routerMock: { refresh: refreshMock, push: vi.fn() } };
});

vi.mock("next/navigation", () => ({
  unstable_isUnrecognizedActionError: (error: unknown) =>
    error instanceof Error && error.message === "unrecognized action",
  useRouter: () => routerMock,
}));

vi.mock("next/image", () => ({
  default: ({ alt, ...props }: { alt: string }) => <img alt={alt} {...props} />,
}));

describe("LocalisationAuditResultPage", () => {
  it("shows the rerun cooldown without crashing the report", () => {
    const audit = {
      ...createSucceededAudit(),
      rerunnable: false,
      rerunAvailableAt: "2026-08-02T12:00:00.000Z",
    };

    render(
      <IntlProvider locale="en" messages={{}} onError={() => undefined}>
        <LocalisationAuditResultPage
          locale="en"
          domainSlug={audit.domainSlug}
          standing={localisationAuditStanding(audit.score ?? 0)}
          relatedScores={localisationAuditRelatedScores()}
          audit={audit}
          readAudit={vi.fn()}
        />
      </IntlProvider>,
    );

    expect(screen.getByRole("heading", { name: "Acme" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Related scores" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Northstar .*Score 91 out of 100$/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "See all public scores" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Audit your site" })).toBeTruthy();
    expect(
      screen.getByText(
        "This report is for acme.example. Enter your URL to get the same localisation score.",
      ),
    ).toBeTruthy();
    expect(screen.getByPlaceholderText("https://your-site.com")).toBeTruthy();
    expect(screen.getByText(/You can re-run this audit once a day/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Re-run audit" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("explains how the score is built and ranks fixes by points gained", () => {
    const audit = createSucceededAudit();

    render(
      <IntlProvider locale="en" messages={{}} onError={() => undefined}>
        <LocalisationAuditResultPage
          locale="en"
          domainSlug={audit.domainSlug}
          standing={localisationAuditStanding(audit.score ?? 0)}
          audit={audit}
          readAudit={vi.fn()}
        />
      </IntlProvider>,
    );

    expect(screen.getByRole("heading", { name: "How your score is built" })).toBeTruthy();
    expect(screen.getByText("Perfect score")).toBeTruthy();
    expect(screen.getByText("Your score")).toBeTruthy();
    expect(screen.getAllByText("potential gain").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^\+\d+\.\d pts$/).length).toBeGreaterThan(0);
    expect(screen.getByRole("group", { name: "Filter checks by dimension" })).toBeTruthy();
  });

  it("shows the live crawl summary while the audit runs", () => {
    const audit = createRunningAudit({ progressStage: "analyzing" });

    render(
      <IntlProvider locale="en" messages={{}} onError={() => undefined}>
        <LocalisationAuditResultPage
          locale="en"
          domainSlug={audit.domainSlug}
          standing={null}
          audit={audit}
          readAudit={vi.fn()}
        />
      </IntlProvider>,
    );

    expect(screen.getByRole("heading", { name: "Auditing acme.example" })).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Audit progress" })).toBeTruthy();
    expect(screen.getByText("6 pages sampled")).toBeTruthy();
    expect(screen.getByText("3 languages found")).toBeTruthy();
    expect(screen.getByText("/pricing")).toBeTruthy();
    expect(screen.getByText("Step 4 of 5")).toBeTruthy();
  });

  describe("while the audit runs", () => {
    const poll = () => act(() => vi.advanceTimersByTimeAsync(2500));

    function renderRunning(
      readAudit: Parameters<typeof LocalisationAuditResultPage>[0]["readAudit"],
    ) {
      const audit = createRunningAudit({ progressStage: "crawling" });
      return render(
        <IntlProvider locale="en" messages={{}} onError={() => undefined}>
          <LocalisationAuditResultPage
            locale="en"
            domainSlug={audit.domainSlug}
            standing={null}
            audit={audit}
            readAudit={readAudit}
          />
        </IntlProvider>,
      );
    }

    beforeEach(() => {
      vi.useFakeTimers();
      refreshMock.mockClear();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("shows each new step, then the report, and stops asking", async () => {
      const readAudit = vi
        .fn()
        .mockResolvedValueOnce(createRunningAudit({ progressStage: "analyzing" }))
        .mockResolvedValue(createSucceededAudit());
      renderRunning(readAudit);

      await poll();
      expect(screen.getByText("Step 4 of 5")).toBeTruthy();
      expect(refreshMock).not.toHaveBeenCalled();

      await poll();
      expect(screen.getByRole("heading", { name: "Acme" })).toBeTruthy();
      expect(refreshMock).toHaveBeenCalledTimes(1);
      await poll();
      expect(readAudit).toHaveBeenCalledTimes(2);
    });

    it("keeps the page and asks again after a failed read", async () => {
      const readAudit = vi
        .fn()
        .mockRejectedValueOnce(new Error("go-svc is down"))
        .mockResolvedValue(createRunningAudit({ progressStage: "analyzing" }));
      renderRunning(readAudit);

      await poll();
      expect(screen.getByRole("progressbar", { name: "Audit progress" })).toBeTruthy();
      await poll();
      expect(screen.getByText("Step 4 of 5")).toBeTruthy();
      expect(refreshMock).not.toHaveBeenCalled();
    });

    it("waits for an answer before it asks again", async () => {
      const readAudit = vi.fn(() => new Promise<never>(() => {}));
      renderRunning(readAudit);

      await poll();
      await poll();
      expect(readAudit).toHaveBeenCalledTimes(1);
    });

    it("loads the new page after a deployment", async () => {
      renderRunning(vi.fn().mockRejectedValue(new Error("unrecognized action")));

      await poll();
      expect(refreshMock).toHaveBeenCalledTimes(1);
    });
  });
});
