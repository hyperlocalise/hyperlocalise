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

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  startTranslationBuild,
  waitForTranslationBuild,
} from "@/lib/projects/files/translation-build-client";

import { DownloadTranslationsDialog } from "./download-translations-dialog";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

vi.mock("@/lib/projects/files/translation-build-client", () => ({
  startTranslationBuild: vi.fn(),
  waitForTranslationBuild: vi.fn(),
  translationBuildDownloadHref: () => "/zip",
}));

function renderDialog(ui: ReactElement) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      {ui}
    </IntlProvider>,
  );
}

describe("DownloadTranslationsDialog", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("downloads the selected source file for the chosen locale", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ greeting: "bonjour" }), {
        status: 200,
        headers: {
          "Content-Disposition": "attachment; filename*=UTF-8''marketing-home-fr-FR.json",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const createObjectUrlMock = vi.fn(() => "blob:translation");
    const revokeObjectUrlMock = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: createObjectUrlMock,
      revokeObjectURL: revokeObjectUrlMock,
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      expect(this.isConnected).toBe(true);
    });

    renderDialog(
      <DownloadTranslationsDialog
        open
        onOpenChange={() => undefined}
        organizationSlug="acme"
        projectId="proj_1"
        sourcePaths={["marketing/home.json", "marketing/pricing.json"]}
        initialSourcePath="marketing/home.json"
        sourceLocale="en-US"
        targetLocales={["fr-FR", "de-DE"]}
      />,
    );

    const scheduledTimeouts: Array<() => void> = [];
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((
      handler: () => void,
    ) => {
      scheduledTimeouts.push(handler);
      return 0;
    }) as typeof setTimeout);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Download" }));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/orgs/acme/projects/proj_1/files/translations/download?sourcePath=marketing%2Fhome.json&locale=fr-FR",
    );
    expect(clickSpy).toHaveBeenCalled();
    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 0);
    expect(revokeObjectUrlMock).not.toHaveBeenCalled();

    for (const scheduledTimeout of scheduledTimeouts) {
      scheduledTimeout();
    }

    expect(revokeObjectUrlMock).toHaveBeenCalledWith("blob:translation");
  });

  it("says what the project delivers, and does not offer to download the rest", () => {
    renderDialog(
      <DownloadTranslationsDialog
        open
        onOpenChange={() => undefined}
        organizationSlug="acme"
        projectId="proj_1"
        sourcePaths={["marketing/home.json"]}
        initialSourcePath="marketing/home.json"
        sourceLocale="en-US"
        targetLocales={["fr-FR"]}
        deliveryRequirement="two_reviews"
      />,
    );

    const approvedOnly = screen.getByRole("checkbox", { name: "Approved translations only" });
    expect(approvedOnly).toBeChecked();
    expect(approvedOnly).toBeDisabled();
    expect(screen.getByText("2 reviewers")).toBeInTheDocument();
    expect(approvedOnly).toHaveAccessibleDescription(/2 reviewers.*Set by this project/);
  });

  it("keeps the chosen language and files when the lists refresh while it is open", () => {
    const dialog = () => (
      <IntlProvider locale="en" messages={{}}>
        <DownloadTranslationsDialog
          open
          onOpenChange={() => undefined}
          organizationSlug="acme"
          projectId="proj_1"
          sourcePaths={["marketing/home.json", "marketing/pricing.json"]}
          initialSourcePath="marketing/home.json"
          sourceLocale="en-US"
          targetLocales={["fr-FR", "de-DE"]}
        />
      </IntlProvider>
    );
    const { rerender } = render(dialog());
    fireEvent.click(screen.getByRole("radio", { name: "German (Germany) de-DE" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "marketing/pricing.json" }));

    rerender(dialog());

    expect(screen.getByRole("radio", { name: "German (Germany) de-DE" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "marketing/home.json" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "marketing/pricing.json" })).toBeChecked();
  });

  it("sends the branch and the chosen export options", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("{}", {
        status: 200,
        headers: { "Content-Disposition": "attachment; filename*=UTF-8''home-fr-FR.json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:x"),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    renderDialog(
      <DownloadTranslationsDialog
        open
        onOpenChange={() => undefined}
        organizationSlug="acme"
        projectId="proj_1"
        sourcePaths={["marketing/home.json"]}
        initialSourcePath="marketing/home.json"
        sourceLocale="en-US"
        targetLocales={["fr-FR", "de-DE"]}
        branch="release-2"
      />,
    );

    fireEvent.click(screen.getByLabelText("Approved translations only"));
    fireEvent.click(screen.getByLabelText("Skip files with no translations"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Download" }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/orgs/acme/projects/proj_1/files/translations/download?sourcePath=marketing%2Fhome.json&locale=fr-FR&branch=release-2&approvedOnly=true&skipUntranslatedFiles=true",
    );
  });

  it("downloads a pseudo-translation, also in a project without languages", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:x"),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    renderDialog(
      <DownloadTranslationsDialog
        open
        onOpenChange={() => undefined}
        organizationSlug="acme"
        projectId="proj_1"
        sourcePaths={["home.json"]}
        initialSourcePath="home.json"
        sourceLocale="en-US"
        targetLocales={[]}
        deliveryRequirement="two_reviews"
      />,
    );

    expect(screen.getByRole("radio", { name: "Pseudo-translation" })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "Approved translations only" })).toBeNull();
    expect(screen.getByRole("radio", { name: "en-XC" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "en-XB" }));
    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/orgs/acme/projects/proj_1/files/translations/download?sourcePath=home.json&locale=en-XB&pseudo=true",
      ),
    );
  });

  it("names the files a zip leaves out, and counts those past the fifth", async () => {
    const build = {
      id: "build_1",
      projectId: "proj_1",
      status: "finished" as const,
      branch: "main",
      locales: ["fr-FR", "de-DE"],
      sourcePaths: null,
      approvedOnly: false,
      skipUntranslatedStrings: false,
      skipUntranslatedFiles: true,
      pseudo: false,
      pathTemplate: "{{target}}/{{sourcePath}}",
      progress: { total: 8, done: 8 },
      fileCount: 1,
      skipped: ["a", "b", "c", "d", "e", "f"].map((name) => ({
        sourcePath: `${name}.json`,
        locale: "de-DE",
        reason: "file_untranslated",
      })),
      failures: [
        { sourcePath: "g.docx", locale: "fr-FR", code: "export_failed", message: "Failed" },
      ],
      error: null,
      createdAt: "2026-12-22T00:00:00.000Z",
      finishedAt: "2026-12-22T00:00:01.000Z",
    };
    vi.mocked(startTranslationBuild).mockResolvedValue(build);
    vi.mocked(waitForTranslationBuild).mockResolvedValue(build);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("zip", { status: 200 })));
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: vi.fn(() => "blob:zip"),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    renderDialog(
      <DownloadTranslationsDialog
        open
        onOpenChange={() => undefined}
        organizationSlug="acme"
        projectId="proj_1"
        sourcePaths={["a.json"]}
        initialSourcePath="a.json"
        sourceLocale="en-US"
        targetLocales={["fr-FR", "de-DE"]}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "All target locales" }));
    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalledOnce());
    const [title, options] = vi.mocked(toast.warning).mock.calls[0]!;
    expect(title).toMatch(/^7 files were left out/);
    renderDialog(<>{options?.description as ReactNode}</>);
    expect(
      screen.getAllByRole("listitem", { hidden: true }).map((item) => item.textContent),
    ).toEqual([
      "a.json (🇩🇪de-DEGerman (Germany))",
      "b.json (🇩🇪de-DEGerman (Germany))",
      "c.json (🇩🇪de-DEGerman (Germany))",
      "d.json (🇩🇪de-DEGerman (Germany))",
      "e.json (🇩🇪de-DEGerman (Germany))",
      "and 2 more",
    ]);
  });
});
