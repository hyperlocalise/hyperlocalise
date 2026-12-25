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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { OtaAccessCheck, OtaIntegration } from "@/lib/ota/integration";
import type { Distribution } from "@/packages/releases/browsing-distributions/distribution";
import { WorkspaceDistributionIntegration } from "./workspace-distribution-integration";
import {
  androidSdkSnippet,
  curlSnippet,
  experimentSnippet,
  fetchSnippet,
  formatSnippet,
  hyperlabResponseSnippet,
  iosSdkSnippet,
  OTA_ANDROID_SDK_PUBLISHED,
  OTA_IOS_SDK_PUBLISHED,
  OTA_SDK_PUBLISHED,
  sdkSnippet,
} from "@/packages/releases/connecting-apps/integration-snippets";
import { liveDistribution } from "@/packages/releases/browsing-distributions/distribution.fixture";

const mocks = vi.hoisted(() => ({ integration: vi.fn(), check: vi.fn() }));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: {
            ":projectId": {
              "ota-distributions": {
                ":distributionId": {
                  integration: { $get: mocks.integration },
                  "access-check": { ":locale": { $get: mocks.check } },
                },
              },
            },
          },
        },
      },
    },
  },
}));

const HASH = "a".repeat(32);

function integrationOf(overrides: Partial<OtaIntegration> = {}): OtaIntegration {
  const baseUrl = overrides.baseUrl ?? "https://public-api.hyperlocalise.com/ota";
  const extension = overrides.format === "android-xml" ? "xml" : "json";
  return {
    baseUrl,
    hosted: true,
    publicHash: HASH,
    manifestUrl: `${baseUrl}/${HASH}/manifest.json`,
    sequence: 24,
    releasedAt: "2026-11-24T09:30:00.000Z",
    timestamp: 1000,
    format: "json",
    locales: ["fr-FR", "ja-JP"].map((locale) => ({
      locale,
      files: [
        {
          path: `/content/${locale}/checkout.${extension}`,
          url: `${baseUrl}/${HASH}/content/${locale}/checkout.${extension}`,
        },
      ],
    })),
    ...overrides,
  };
}

const custom = integrationOf({ baseUrl: "https://cdn.example.com/strings", hosted: false });

describe("snippets", () => {
  it("gives the SDK a base URL only when the Hyperlocalise CDN does not serve the files", () => {
    expect(sdkSnippet(integrationOf(), "fr-FR").code).not.toContain("baseUrl");
    expect(sdkSnippet(custom, "fr-FR").code).toContain(
      'baseUrl: "https://cdn.example.com/strings"',
    );
  });

  it("reads messages from JSON and raw files from other formats", () => {
    expect(sdkSnippet(integrationOf(), "fr-FR").code).toContain('ota.getMessages("fr-FR")');
    const xml = sdkSnippet(integrationOf({ format: "android-xml" }), "fr-FR").code;
    expect(xml).toContain('ota.getContent("fr-FR")');
    expect(xml).not.toContain("fallbackMessages");
  });

  it("uses the storage's own URL and the format's own language", () => {
    expect(curlSnippet(custom, "ja-JP").code).toContain(
      `https://cdn.example.com/strings/${HASH}/content/ja-JP/checkout.json?t=1000`,
    );
    expect(fetchSnippet(custom).code).toContain(`"https://cdn.example.com/strings/${HASH}"`);
    expect(formatSnippet(integrationOf({ format: "android-xml" }), "fr-FR").fileName).toBe(
      "OtaStrings.kt",
    );
    expect(formatSnippet(integrationOf({ format: "ios-strings" }), "fr-FR").fileName).toBe(
      "OtaStrings.swift",
    );
  });

  it("starts the iOS SDK with a base URL only for the workspace's own storage", () => {
    expect(iosSdkSnippet(integrationOf()).code).toContain(
      `Hyperlocalise.start(OTAConfiguration(hash: "${HASH}"))`,
    );
    expect(iosSdkSnippet(custom).code).toContain(
      'baseURL: URL(string: "https://cdn.example.com/strings")',
    );
  });

  it("starts the Android SDK with a base URL only for the workspace's own storage", () => {
    expect(androidSdkSnippet(integrationOf()).code).toContain(
      `Hyperlocalise.init(this, OtaConfig(hash = "${HASH}"))`,
    );
    expect(androidSdkSnippet(custom).code).toContain('baseUrl = "https://cdn.example.com/strings"');
  });

  it("reads the escapes of Android files", () => {
    const { code } = formatSnippet(integrationOf({ format: "android-xml" }), "fr-FR");
    expect(code).toContain(String.raw`Regex("""\\(?:u([0-9a-fA-F]{4})|(.))""")`);
  });

  it("names the default distribution and the visitor for an app in an experiment", () => {
    for (const sdk of ["javascript", "ios", "android"] as const) {
      // Kotlin names an argument with "=", the others with ":".
      const code = experimentSnippet(custom, "ja-JP", sdk).code.replaceAll(" = ", ": ");
      expect(code).toContain(`hash: "${HASH}"`);
      expect(code).toContain("https://cdn.example.com/strings");
      expect(code).toContain('targetingKey: "visitor-123"');
      expect(experimentSnippet(integrationOf(), "ja-JP", sdk).code).not.toMatch(/baseUrl/i);
    }
  });

  it("escapes file names that would end a shell or code string", () => {
    const odd = integrationOf({
      locales: [
        {
          locale: "fr-FR",
          files: [
            { path: '/content/fr-FR/it\'s "new".json', url: `https://x.test/it's "new".json` },
          ],
        },
      ],
    });
    expect(curlSnippet(odd, "fr-FR").code).toContain(
      "'https://x.test/it%27s%20%22new%22.json?t=1000'",
    );
  });

  it("shows baseUrl in the Hyperlab answer only for the workspace's own storage", () => {
    expect(JSON.parse(hyperlabResponseSnippet(integrationOf(), "main").code).metadata.ota).toEqual({
      hash: HASH,
      branch: "main",
      format: "json",
    });
    expect(hyperlabResponseSnippet(custom, "main").code).toContain(
      "https://cdn.example.com/strings",
    );
  });
});

describe("DistributionIntegration", () => {
  const onReview = vi.fn();
  const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

  function show(distribution: Partial<Distribution> = {}, integration = integrationOf()) {
    mocks.integration.mockResolvedValue(answer({ integration }));
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <IntlProvider locale="en" messages={{}}>
          <WorkspaceDistributionIntegration
            scope={{ organizationSlug: "acme", projectId: "project_1" }}
            distribution={{ ...liveDistribution, ...distribution }}
            onReview={onReview}
          />
        </IntlProvider>
      </QueryClientProvider>,
    );
    return userEvent.setup();
  }

  function serveCheck(results: OtaAccessCheck["results"]) {
    mocks.check.mockResolvedValue(answer({ check: { results } }));
  }

  beforeEach(() => vi.resetAllMocks());

  it("links the live manifest and files", async () => {
    show();
    expect(await screen.findByText("Release 24")).toBeInTheDocument();
    expect(screen.getByText("Open manifest").closest("a")).toHaveAttribute(
      "href",
      integrationOf().manifestUrl,
    );
    expect(screen.getByRole("link", { name: "Open checkout.json" })).toHaveAttribute(
      "href",
      `${integrationOf().locales[0]!.files[0]!.url}?t=1000`,
    );
  });

  it("shows no install command while the package is not on npm", async () => {
    show();
    await screen.findByText("Release 24");
    expect(screen.queryAllByText(/npm install/)).toHaveLength(OTA_SDK_PUBLISHED ? 1 : 0);
  });

  it("offers the iOS SDK only for iOS files, and only once its package is out", async () => {
    show({}, integrationOf({ format: "ios-strings" }));
    await screen.findByText("Release 24");
    expect(screen.queryAllByRole("tab", { name: "iOS SDK" })).toHaveLength(
      OTA_IOS_SDK_PUBLISHED ? 1 : 0,
    );
  });

  it("offers the Android SDK only for Android files, and only once it is out", async () => {
    show({}, integrationOf({ format: "android-xml" }));
    await screen.findByText("Release 24");
    expect(screen.queryAllByRole("tab", { name: "Android SDK" })).toHaveLength(
      OTA_ANDROID_SDK_PUBLISHED ? 1 : 0,
    );
  });

  it("asks for a release first, without a URL that does not work yet", async () => {
    const user = show({ manifestUrl: null, latestRelease: null });
    await user.click(screen.getByRole("button", { name: "Review first release" }));
    expect(onReview).toHaveBeenCalledOnce();
    expect(mocks.integration).not.toHaveBeenCalled();
    expect(screen.queryByText("Open manifest")).toBeNull();
  });

  it("offers no setup for a revoked distribution", () => {
    show({ manifestUrl: null, revokedAt: "2026-12-01T00:00:00.000Z" });
    expect(screen.getByText("This distribution is revoked")).toBeInTheDocument();
  });

  it("says which file apps cannot read and where to fix it, then passes on a retry", async () => {
    const url = custom.manifestUrl;
    serveCheck([{ url, status: "denied", allowsBrowsers: false }]);
    const user = show({ destinationId: "dest_1" }, custom);
    await user.click(await screen.findByRole("button", { name: "Test access" }));
    expect(await screen.findByText("Access denied")).toBeInTheDocument();
    expect(screen.getByText("Open storage settings").closest("a")).toHaveAttribute(
      "href",
      "/org/acme/settings/integrations/storage?destination=dest_1",
    );

    serveCheck([{ url, status: "ok", allowsBrowsers: true }]);
    await user.click(screen.getByRole("button", { name: "Test access" }));
    expect(await screen.findByText("Apps can read this release")).toBeInTheDocument();
  });

  it("warns when only web apps are locked out", async () => {
    serveCheck([{ url: custom.manifestUrl, status: "ok", allowsBrowsers: false }]);
    const user = show({}, custom);
    await user.click(await screen.findByRole("button", { name: "Test access" }));
    expect(await screen.findByText(/Allow cross-origin requests/)).toBeInTheDocument();
  });
});
